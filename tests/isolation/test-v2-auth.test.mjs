import assert from 'node:assert/strict';
import test from 'node:test';
import { createPerUserAuthHandler } from '../../netlify/lib/per-user-auth.mjs';
import { createTestAuthPolicy, isolatedGoogleEnabled, legacyOwnerOriginAllowed, testV2Origin } from '../../netlify/lib/test-v2-auth-policy.mjs';

const production = 'https://jangililifeplanner.netlify.app';
const oldTest = 'https://test--jangililifeplanner.netlify.app';
const permalink = 'https://deploy-id--jangililifeplanner.netlify.app';
const alice = { id: 'test-alice', email: 'alice@example.test' };
const outsider = { id: 'not-approved', email: 'other@example.test' };
const env = { PLANNER_TEST_V2_AUTH_ENABLED: 'true', PLANNER_TEST_V2_EMAILS: ' Alice@Example.Test ' };
const request = (action, { site = testV2Origin, body, origin = site } = {}) => new Request(`${site}/api/v2/auth/${action}`, body === undefined ? undefined : {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
function handler(overrides = {}) {
  return createPerUserAuthHandler({
    ...createTestAuthPolicy(env),
    getUser: async () => null,
    login: async () => alice,
    acceptInvite: async () => alice,
    logout: async () => {},
    verifyOrigin: (r) => { if (r.headers.get('origin') !== new URL(r.url).origin) throw Error('Invalid origin'); },
    ...overrides,
  });
}

test('test-v2 auth fails closed without the branch flag, email list, or exact host', async () => {
  for (const disabled of [{}, { ...env, PLANNER_TEST_V2_AUTH_ENABLED: 'false' }, { ...env, PLANNER_TEST_V2_EMAILS: '' }]) {
    assert.equal((await handler(createTestAuthPolicy(disabled))(request('session'))).status, 503);
  }
  for (const site of [production, oldTest, permalink]) {
    assert.equal((await handler()(request('session', { site }))).status, 503);
  }
});

test('test-v2 does not reach legacy owner endpoints or Google setup even with an inherited flag', () => {
  for (const host of [testV2Origin, permalink, production, oldTest]) {
    const req = request('session', { site: host });
    assert.equal(isolatedGoogleEnabled(req, { PLANNER_V2_ENABLED: 'true' }), false);
    assert.equal(legacyOwnerOriginAllowed(req), [production, oldTest].includes(host));
  }
});

test('test-v2 login only asks Identity about allowlisted emails and checks the returned user', async () => {
  const calls = [];
  const auth = handler({ login: async (email) => { calls.push(email); return email === alice.email ? alice : outsider; } });
  assert.equal((await auth(request('sign-in', { body: { email: outsider.email, password: 'example-password' } }))).status, 401);
  assert.deepEqual(calls, []);
  assert.equal((await auth(request('sign-in', { body: { email: alice.email, password: 'example-password' } }))).status, 204);
  assert.deepEqual(calls, [alice.email]);
  let cleared = false;
  const wrong = handler({ login: async () => outsider, logout: async () => { cleared = true; } });
  assert.equal((await wrong(request('sign-in', { body: { email: alice.email, password: 'example-password' } }))).status, 401);
  assert.equal(cleared, true);
});

test('test-v2 rejects an existing non-allowlisted Identity session', async () => {
  assert.deepEqual(await (await handler({ getUser: async () => outsider })(request('session'))).json(), { signedIn: false });
  assert.deepEqual(await (await handler({ getUser: async () => alice })(request('session'))).json(), { signedIn: true });
});

test('signup is by approved invitation, not public signup or cross-origin requests', async () => {
  const body = { token: 'example-invite-token', password: 'example-password' };
  assert.equal((await handler()(request('sign-up', { body }))).status, 404);
  assert.equal((await handler()(request('accept-invite', { body, origin: production }))).status, 403);
  assert.equal((await handler()(request('accept-invite', { body }))).status, 204);
  let cleared = false;
  const other = handler({ acceptInvite: async () => outsider, logout: async () => { cleared = true; } });
  assert.equal((await other(request('accept-invite', { body }))).status, 400);
  assert.equal(cleared, true);
});
