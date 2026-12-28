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
    signupEnabled: () => true,
    verifyOrigin: (request) => { if (request.headers.get('origin') !== origin) throw Error('Invalid origin'); },
    getUser: async () => null,
    getSettings: async () => ({ disableSignup: false, autoconfirm: false }),
    signup: async (...args) => { calls.push(['signup', ...args]); return { id: 'identity-a' }; },
    login: async (...args) => { calls.push(['login', ...args]); return { id: 'identity-a' }; },
    logout: async () => { calls.push(['logout']); },
    ...overrides,
  });
  return { handler, calls };
}

test('auth and signup fail closed when the feature is off', async () => {
  assert.equal((await fixture({ enabled: () => false }).handler(session())).status, 503);
  const off = fixture({ signupEnabled: () => false });
  assert.equal((await off.handler(post('sign-up', { email: 'a@example.test', password: 'sample-password' }))).status, 503);
  assert.deepEqual(off.calls, []);
});

test('sessions reveal only whether the user is signed in and are not cached', async () => {
  const { handler } = fixture({ getUser: async () => ({ id: 'identity-a', email: 'a@example.test' }) });
  const response = await handler(session());
  assert.deepEqual(await response.json(), { signedIn: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await (await fixture().handler(session())).json(), { signedIn: false });
});

test('writes from other origins never reach Identity', async () => {
  const { handler, calls } = fixture();
  for (const action of ['sign-in', 'sign-out', 'sign-up']) {
    assert.equal((await handler(post(action, {}, { origin: 'https://other.test' }))).status, 403);
  }
  assert.deepEqual(calls, []);
});

test('sign-in forwards the exact password and returns no credentials', async () => {
  const { handler, calls } = fixture();
  const response = await handler(post('sign-in', { email: ' a@example.test ', password: ' sample-password ' }));
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.deepEqual(calls, [['login', 'a@example.test', ' sample-password ']]);
  assert.equal((await handler(post('sign-out', {}))).status, 204);
  assert.deepEqual(calls.at(-1), ['logout']);
});

test('malformed, oversized and non-JSON requests never reach Identity', async () => {
  const { handler, calls } = fixture();
  assert.equal((await handler(post('sign-in', '{'))).status, 400);
  assert.equal((await handler(post('sign-in', 'x'.repeat(9_000)))).status, 413);
  assert.equal((await handler(post('sign-in', {}, { 'content-type': 'text/plain' }))).status, 415);
  assert.equal((await handler(post('sign-up', { email: 'a@example.test', password: 'short' }))).status, 400);
  assert.deepEqual(calls, []);
});

test('sign-in failures hide provider details and handle rate limits', async () => {
  const request = () => post('sign-in', { email: 'a@example.test', password: 'sample-password' });
  const { handler } = fixture({ login: async () => { throw new Error('provider-private-detail'); } });
  const response = await handler(request());
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /provider-private-detail/);
  const limited = fixture({ login: async () => { throw Object.assign(new Error(), { status: 429 }); } });
  assert.equal((await limited.handler(request())).status, 429);
});

test('sign-up requires provider email confirmation and sends no password back', async () => {
  const data = { email: ' a@example.test ', password: ' sample-password ' };
  const { handler, calls } = fixture();
  const response = await handler(post('sign-up', data));
  assert.equal(response.status, 202);
  assert.deepEqual(calls, [['signup', 'a@example.test', ' sample-password ']]);
  assert.doesNotMatch(await response.text(), /sample-password/);
  for (const settings of [{ disableSignup: true, autoconfirm: false }, { disableSignup: false, autoconfirm: true }, {}]) {
    const unavailable = fixture({ getSettings: async () => settings });
    assert.equal((await unavailable.handler(post('sign-up', data))).status, 503);
    assert.deepEqual(unavailable.calls, []);
  }
});

test('sign-up does not reveal whether an email is registered', async () => {
  const data = { email: 'a@example.test', password: 'sample-password' };
  const already = fixture({ signup: async () => { throw Object.assign(new Error('existing user'), { status: 422 }); } });
  const response = await already.handler(post('sign-up', data));
  assert.equal(response.status, 202);
  assert.doesNotMatch(await response.text(), /existing user/);
  assert.equal((await fixture({ getUser: async () => ({ id: 'a' }) }).handler(post('sign-up', data))).status, 409);
});
