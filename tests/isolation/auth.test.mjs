import assert from 'node:assert/strict';
import test from 'node:test';
import { createPerUserAuthHandler } from '../../netlify/lib/per-user-auth.mjs';

const origin = 'https://example.test';
const post = (action, value, options = {}) => new Request(`${origin}/api/v2/auth/${action}`, {
  method: 'POST', headers: { origin, 'content-type': 'application/json', ...options },
  body: typeof value === 'string' ? value : JSON.stringify(value),
});
const session = () => new Request(`${origin}/api/v2/auth/session`);
function fixture(overrides = {}) {
  const calls = [];
  const handler = createPerUserAuthHandler({
    enabled: () => true,
    verifyOrigin: (request) => { if (request.headers.get('origin') !== origin) throw Error('Invalid origin'); },
    getUser: async () => null,
    login: async (...args) => { calls.push(['login', ...args]); return { id: 'identity-a' }; },
    logout: async () => { calls.push(['logout']); },
    acceptInvite: async (...args) => { calls.push(['invite', ...args]); return { id: 'identity-a' }; },
    ...overrides,
  });
  return { handler, calls };
}

test('auth is off by default in deployment and exposes no public signup route', async () => {
  assert.equal((await fixture({ enabled: () => false }).handler(session())).status, 503);
  assert.equal((await fixture().handler(post('sign-up', {}))).status, 404);
});

test('session returns only the signed-in flag and never caches it', async () => {
  const { handler } = fixture({ getUser: async () => ({ id: 'identity-a', email: 'a@example.test' }) });
  const response = await handler(session());
  assert.deepEqual(await response.json(), { signedIn: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await (await fixture().handler(session())).json(), { signedIn: false });
});

test('writes from other origins never reach Identity', async () => {
  const { handler, calls } = fixture();
  for (const action of ['sign-in', 'sign-out', 'accept-invite']) {
    assert.equal((await handler(post(action, {}, { origin: 'https://other.test' }))).status, 403);
  }
  assert.deepEqual(calls, []);
});

test('sign-in forwards the exact password and returns no credentials', async () => {
  const { handler, calls } = fixture();
  const response = await handler(post('sign-in', { email: ' a@example.test ', password: ' example-test ' }));
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.deepEqual(calls, [['login', 'a@example.test', ' example-test ']]);
  assert.equal((await handler(post('sign-out', {}))).status, 204);
  assert.deepEqual(calls.at(-1), ['logout']);
});

test('malformed, oversized and non-JSON sign-ins never reach Identity', async () => {
  const { handler, calls } = fixture();
  assert.equal((await handler(post('sign-in', '{'))).status, 400);
  assert.equal((await handler(post('sign-in', 'x'.repeat(9_000)))).status, 413);
  assert.equal((await handler(post('sign-in', {}, { 'content-type': 'text/plain' }))).status, 415);
  assert.deepEqual(calls, []);
});

test('sign-in failures hide provider details and handle rate limits', async () => {
  const request = () => post('sign-in', { email: 'a@example.test', password: 'example-test' });
  const { handler } = fixture({ login: async () => { throw new Error('provider-private-detail'); } });
  const response = await handler(request());
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /provider-private-detail/);
  const limited = fixture({ login: async () => { throw Object.assign(new Error(), { status: 429 }); } });
  assert.equal((await limited.handler(request())).status, 429);
});

test('only the signed-out invitation flow sends a valid token to Identity', async () => {
  const payload = { token: 'example-test-invite', password: 'example-test' };
  const { handler, calls } = fixture();
  assert.equal((await handler(post('accept-invite', { ...payload, token: '' }))).status, 400);
  assert.deepEqual(calls, []);
  assert.equal((await handler(post('accept-invite', payload))).status, 204);
  assert.deepEqual(calls, [['invite', payload.token, payload.password]]);
  const signedIn = fixture({ getUser: async () => ({ id: 'identity-b' }) });
  assert.equal((await signedIn.handler(post('accept-invite', payload))).status, 409);
  assert.deepEqual(signedIn.calls, []);
});
