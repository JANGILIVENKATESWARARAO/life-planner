import assert from 'node:assert/strict';
import test from 'node:test';
import { createPerUserAuthHandler } from '../../netlify/lib/per-user-auth.mjs';
import { createUnifiedAuthPolicy, isolatedGoogleEnabled, legacyOwnerOriginAllowed, testV2Origin } from '../../netlify/lib/test-v2-auth-policy.mjs';

const production = 'https://jangililifeplanner.netlify.app';
const oldTest = 'https://test--jangililifeplanner.netlify.app';
const permalink = 'https://deploy-id--jangililifeplanner.netlify.app';
const request = (site, action = 'session', body) => new Request(`${site}/api/v2/auth/${action}`, body === undefined ? undefined : {
  method: 'POST', headers: { origin: site, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
function handler(env, calls = []) {
  return createPerUserAuthHandler({
    ...createUnifiedAuthPolicy(env),
    getUser: async () => null,
    getSettings: async () => ({ disableSignup: false, autoconfirm: false }),
    signup: async (...args) => { calls.push(args); return { id: 'user' }; },
    login: async () => ({ id: 'user' }),
    logout: async () => {},
    verifyOrigin: (r) => { if (r.headers.get('origin') !== new URL(r.url).origin) throw Error('Invalid origin'); },
  });
}
const envFor = (site) => ({ PLANNER_AUTH_ORIGIN: site, PLANNER_AUTH_ENABLED: 'true', PLANNER_SIGNUP_ENABLED: 'true' });

test('same signup behavior is used for configured test-v2 and production', async () => {
  for (const site of [testV2Origin, production]) {
    const calls = [];
    const auth = handler(envFor(site), calls);
    const data = { email: 'someone@example.test', password: 'sample-password' };
    assert.equal((await auth(request(site, 'sign-up', data))).status, 202);
    assert.deepEqual(calls, [['someone@example.test', 'sample-password']]);
  }
});

test('auth fails closed for a missing flag, invalid URL or wrong host', async () => {
  for (const env of [{}, { ...envFor(testV2Origin), PLANNER_AUTH_ENABLED: 'false' },
    { ...envFor(testV2Origin), PLANNER_AUTH_ORIGIN: 'https://other.test/path' }]) {
    assert.equal((await handler(env)(request(testV2Origin))).status, 503);
  }
  for (const site of [production, oldTest, permalink]) {
    assert.equal((await handler(envFor(testV2Origin))(request(site))).status, 503);
  }
});

test('signup is unavailable without an explicit registration flag', async () => {
  const env = { ...envFor(testV2Origin), PLANNER_SIGNUP_ENABLED: 'false' };
  const calls = [];
  const response = await handler(env, calls)(request(testV2Origin, 'sign-up', { email: 'a@example.test', password: 'sample-password' }));
  assert.equal(response.status, 503);
  assert.deepEqual(calls, []);
});

test('test-v2 cannot reach legacy owner APIs or the old Google setup flag', () => {
  for (const host of [testV2Origin, permalink, production, oldTest]) {
    const req = request(host);
    assert.equal(isolatedGoogleEnabled(req, { PLANNER_V2_ENABLED: 'true' }), false);
    assert.equal(legacyOwnerOriginAllowed(req), [production, oldTest].includes(host));
  }
});
