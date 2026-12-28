import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { createPerUserSetupHandler, decryptToken } from '../../netlify/lib/per-user-setup.mjs';

const origin = 'https://isolated.example';
const clientId = 'test-client.apps.googleusercontent.com';
const tokenKey = randomBytes(32);
const config = { siteOrigin: origin, clientId, clientSecret: 'secret', tokenKey: tokenKey.toString('base64'),
  stateKey: randomBytes(32).toString('base64'), pickerApiKey: 'picker-key', appId: '474295982382' };
const sheetA = 'SheetOwnedByAlice_1234567890';
const sheetB = 'SheetOwnedByBob_123456789012';
let db;
const query = (text, values = []) => db.query(text, values);
const calls = [];
const transaction = (work) => db.transaction((tx) => work((text, values) => tx.query(text, values)));
function pauseNextRequest(match) {
  let entered, resume;
  const started = new Promise((resolve) => { entered = resolve; });
  const paused = new Promise((resolve) => { resume = resolve; });
  return { started, resume, fetch: async (url, init) => {
    if (match(url, init)) { entered(); await paused; }
    return fakeFetch(url, init);
  } };
}
const idToken = (claims) => `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: clientId,
  exp: Math.floor(Date.now() / 1000) + 600, ...claims })).toString('base64url')}.y`;
// Google mock: code "<who>" signs in as google-<who>; refresh "rt-<who>"; access "at-<who>".
// Drive: Alice owns sheetA; Bob owns sheetB; "picked" files are visible, others 404 (drive.file behaviour).
async function fakeFetch(url, init = {}) {
  calls.push(String(url));
  const ok = (body) => new Response(JSON.stringify(body), { status: 200 });
  if (url === 'https://oauth2.googleapis.com/token') {
    const form = new URLSearchParams(init.body.toString());
    if (form.get('grant_type') === 'refresh_token') return ok({ access_token: `at-${form.get('refresh_token').slice(3)}` });
    assert.ok(form.get('code_verifier'));
    const who = form.get('code');
    if (who === 'noscope') return ok({ access_token: 'a', refresh_token: 'rt-noscope', scope: 'openid', id_token: idToken({ sub: 'google-noscope' }) });
    if (who === 'badaud') return ok({ access_token: 'a', refresh_token: 'rt-x', scope: 'openid https://www.googleapis.com/auth/drive.file', id_token: idToken({ sub: 'g', aud: 'other' }) });
    return ok({ access_token: `at-${who}`, refresh_token: `rt-${who}`, scope: 'openid https://www.googleapis.com/auth/drive.file', id_token: idToken({ sub: `google-${who}` }) });
  }
  const who = (init.headers?.Authorization ?? '').replace('Bearer at-', '');
  if (String(url).startsWith('https://sheets.googleapis.com/v4/spreadsheets')) return ok({ spreadsheetId: `Created_${who}_abcdefghijklmnop` });
  const m = String(url).match(/drive\/v3\/files\/([^?]+)/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const owner = id === sheetA ? 'alice' : id === sheetB ? 'bob' : null;
    if (!owner) return new Response('{}', { status: 404 });
    return ok({ id, mimeType: 'application/vnd.google-apps.spreadsheet', trashed: false, ownedByMe: owner === who, capabilities: { canEdit: owner === who } });
  }
  throw new Error(`unexpected ${url}`);
}
const handler = (identityId, enabled = true, provider = fakeFetch) => createPerUserSetupHandler({
  enabled: () => enabled, getIdentity: async () => identityId ? { id: identityId } : null, query,
  verifyOrigin: (r) => { if (r.headers.get('origin') !== origin) throw Error('origin'); }, fetch: provider, config, transaction,
});
const post = (path, body, from = origin) => new Request(`${origin}${path}`, { method: 'POST',
  headers: { origin: from, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const get = (path, cookie = '') => new Request(`${origin}${path}`, { headers: cookie ? { cookie } : {} });

async function startFor(identityId) {
  const res = await handler(identityId)(post('/api/v2/google/start'));
  assert.equal(res.status, 200);
  const url = new URL((await res.json()).authorizationUrl);
  return { url, state: url.searchParams.get('state'), cookie: res.headers.get('set-cookie').split(';')[0] };
}
async function callback(identityId, { state, cookie }, code) {
  const res = await handler(identityId)(get(`/api/v2/google/callback?state=${state}&code=${code}`, cookie));
  assert.equal(res.status, 303);
  return new URL(res.headers.get('location')).searchParams.get('google');
}
const connect = async (id, code) => callback(id, await startFor(id), code);
const userId = async (id) => (await query('SELECT user_id FROM planner_private.accounts WHERE identity_subject = $1', [id])).rows[0].user_id;

before(async () => {
  db = await PGlite.create();
  await db.exec(await readFile(new URL('../../netlify/database/migrations/20261228110000_create_per_user_isolation.sql', import.meta.url), 'utf8'));
});
after(async () => { if (db) await db.close(); });

test('off by default, needs sign-in, blocks cross-origin writes', async () => {
  assert.equal((await handler('alice', false)(get('/api/v2/setup/status'))).status, 503);
  assert.equal((await handler(null)(get('/api/v2/setup/status'))).status, 401);
  assert.equal((await handler('alice')(post('/api/v2/google/start', undefined, 'https://evil.invalid'))).status, 403);
  await query("INSERT INTO planner_private.accounts(identity_subject,status) VALUES ('off','disabled')");
  assert.equal((await handler('off')(get('/api/v2/setup/status'))).status, 403);
});

test('start uses per-file scope, PKCE and a one-time state bound to this browser', async () => {
  const s = await startFor('alice');
  assert.equal(s.url.searchParams.get('scope'), 'openid https://www.googleapis.com/auth/drive.file');
  assert.equal(s.url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(s.url.searchParams.get('redirect_uri'), `${origin}/api/v2/google/callback`);
  assert.equal(await callback('alice', { ...s, cookie: '__Host-lp_setup=stolen' }, 'alice'), 'expired');
  assert.equal(await callback('bob', s, 'alice'), 'expired');
  const fresh = await startFor('alice');
  assert.equal(await callback('alice', s, 'alice'), 'expired', 'older tab cannot finish');
  assert.equal(await callback('alice', fresh, 'alice'), 'connected');
  assert.equal(await callback('alice', fresh, 'alice'), 'expired', 'replay is rejected');
  const row = (await query('SELECT * FROM planner_private.sheet_google_connections WHERE user_id = $1', [await userId('alice')])).rows[0];
  assert.equal(row.google_subject, 'google-alice');
  assert.ok(!Buffer.from(row.token_ciphertext).toString('latin1').includes('rt-alice'), 'token is encrypted');
  assert.equal(decryptToken(tokenKey, row.user_id, row.google_subject, row), 'rt-alice');
  assert.throws(() => decryptToken(tokenKey, row.user_id, 'google-bob', row), 'token is bound to its owner');
});

test('callback fails closed without a verified session and does not exchange a code', async () => {
  const s = await startFor('signed-out-user');
  calls.length = 0;
  const response = await handler(null)(get(`/api/v2/google/callback?state=${s.state}&code=signed-out-user`, s.cookie));
  assert.equal(response.status, 303);
  assert.equal(new URL(response.headers.get('location')).searchParams.get('google'), 'sign-in-required');
  assert.equal(response.headers.get('set-cookie'), null, 'a stale callback does not erase a newer setup cookie');
  assert.equal(calls.includes('https://oauth2.googleapis.com/token'), false);
  const id = await userId('signed-out-user');
  assert.equal((await query('SELECT count(*)::int n FROM planner_private.sheet_google_connections WHERE user_id = $1', [id])).rows[0].n, 0);
});

test('callback fails closed if Identity cannot verify the request', async () => {
  const s = await startFor('identity-error-user');
  calls.length = 0;
  const brokenIdentity = createPerUserSetupHandler({
    enabled: () => true,
    getIdentity: async () => { throw Error('Identity unavailable'); },
    query,
    transaction,
    verifyOrigin: () => {},
    fetch: fakeFetch,
    config,
  });
  const res = await brokenIdentity(get(`/api/v2/google/callback?state=${s.state}&code=identity-error-user`, s.cookie));
  assert.equal(new URL(res.headers.get('location')).searchParams.get('google'), 'sign-in-required');
  assert.equal(calls.includes('https://oauth2.googleapis.com/token'), false);
  assert.equal((await query('SELECT count(*)::int n FROM planner_private.sheet_google_connections WHERE user_id = $1', [await userId('identity-error-user')])).rows[0].n, 0);
});

test('callback rejects a disabled account even if Identity still returns its subject', async () => {
  const s = await startFor('disabled-during-setup');
  await query("UPDATE planner_private.accounts SET status = 'disabled' WHERE identity_subject = 'disabled-during-setup'");
  calls.length = 0;
  assert.equal(await callback('disabled-during-setup', s, 'disabled-during-setup'), 'expired');
  assert.equal(calls.includes('https://oauth2.googleapis.com/token'), false);
});

test('rejects missing permission and tokens for another app', async () => {
  assert.equal(await connect('carol', 'noscope'), 'missing-permission');
  assert.equal(await connect('carol', 'badaud'), 'failed');
  assert.equal((await query('SELECT count(*)::int n FROM planner_private.sheet_google_connections WHERE user_id = $1', [await userId('carol')])).rows[0].n, 0);
});

test('guest cancel stops a late Google callback and removes half-done setup', async () => {
  const s = await startFor('dave');
  const res = await handler('dave')(post('/api/v2/setup/cancel'));
  assert.deepEqual(await res.json(), { mode: 'guest', setupKept: false });
  assert.equal(await callback('dave', s, 'dave'), 'expired');
  assert.equal(await connect('dave', 'dave'), 'connected');
  calls.length = 0;
  await handler('dave')(post('/api/v2/setup/cancel'));
  assert.equal(calls.length, 0, 'guest cancel does not revoke a shared Google grant');
  assert.equal((await query('SELECT count(*)::int n FROM planner_private.sheet_google_connections WHERE user_id = $1', [await userId('dave')])).rows[0].n, 0);
});

test('two accounts: each links only a sheet they own, never the other one', async () => {
  const a = handler('alice');
  const b = handler('bob');
  assert.equal(await connect('bob', 'bob'), 'connected');
  assert.equal((await b(post('/api/v2/setup/sheet', { mode: 'link', spreadsheetId: sheetA }))).status, 403, 'Bob cannot link Alice sheet');
  assert.equal((await b(post('/api/v2/setup/sheet', { mode: 'link', spreadsheetId: 'NeverPickedSheet_123456789' }))).status, 403);
  assert.equal((await b(post('/api/v2/setup/sheet', { mode: 'link', spreadsheetId: sheetB, userId: 'x' }))).status, 400);
  assert.equal((await a(post('/api/v2/setup/sheet', { mode: 'link', spreadsheetId: sheetA }))).status, 201);
  assert.equal((await a(post('/api/v2/setup/sheet', { mode: 'create' }))).status, 409, 'one sheet per account');
  assert.equal((await b(post('/api/v2/setup/sheet', { mode: 'create' }))).status, 201);
  // A second account cannot claim Alice's sheet even by writing to the database directly.
  await assert.rejects(query(`INSERT INTO planner_private.sheet_links(user_id, connection_id, spreadsheet_id)
    SELECT user_id, connection_id, $1 FROM planner_private.sheet_google_connections WHERE google_subject = 'google-bob'`, [sheetA]));
  const sa = await (await a(get('/api/v2/setup/status'))).json();
  const sb = await (await b(get('/api/v2/setup/status'))).json();
  assert.deepEqual(sa, { googleConnected: true, sheetLinked: true, spreadsheetId: sheetA });
  assert.deepEqual(sb, { googleConnected: true, sheetLinked: true, spreadsheetId: 'Created_bob_abcdefghijklmnop' });
  const cancel = await (await a(post('/api/v2/setup/cancel'))).json();
  assert.deepEqual(cancel, { mode: 'guest', setupKept: true }, 'guest does not wipe a finished setup');
});

test('picker token is only for the signed-in user and never includes the refresh token', async () => {
  const body = await (await handler('bob')(post('/api/v2/google/picker-token'))).json();
  assert.deepEqual(body, { accessToken: 'at-bob', apiKey: 'picker-key', appId: '474295982382', clientId });
  assert.equal((await handler('erin')(post('/api/v2/google/picker-token'))).status, 409);
});

function callbackRequest(s, code) {
  return get(`/api/v2/google/callback?state=${s.state}&code=${code}`, s.cookie);
}
const googleResult = (response) => new URL(response.headers.get('location')).searchParams.get('google');
const counts = async (identity) => {
  const id = await userId(identity);
  const { rows } = await query(`SELECT
    (SELECT count(*)::int FROM planner_private.sheet_google_connections WHERE user_id = $1) AS connections,
    (SELECT count(*)::int FROM planner_private.sheet_links WHERE user_id = $1) AS links`, [id]);
  return rows[0];
};

test('guest cancel wins over an unfinished Google code exchange', { timeout: 5000 }, async () => {
  const id = 'cancel-exchange';
  const started = await startFor(id);
  const pause = pauseNextRequest((url) => url === 'https://oauth2.googleapis.com/token');
  const pending = handler(id, true, pause.fetch)(callbackRequest(started, id));
  try {
    await pause.started;
    assert.deepEqual(await (await handler(id)(post('/api/v2/setup/cancel'))).json(), { mode: 'guest', setupKept: false });
  } finally { pause.resume(); }
  assert.equal(googleResult(await pending), 'cancelled');
  assert.deepEqual(await counts(id), { connections: 0, links: 0 });
});

test('starting again prevents an older exchange from replacing a newer Google connection', { timeout: 5000 }, async () => {
  const id = 'restart-exchange';
  const started = await startFor(id);
  const pause = pauseNextRequest((url) => url === 'https://oauth2.googleapis.com/token');
  const pending = handler(id, true, pause.fetch)(callbackRequest(started, 'old-google'));
  try {
    await pause.started;
    assert.equal(await connect(id, 'new-google'), 'connected');
  } finally { pause.resume(); }
  assert.equal(googleResult(await pending), 'cancelled');
  const { rows } = await query('SELECT google_subject FROM planner_private.sheet_google_connections WHERE user_id = $1', [await userId(id)]);
  assert.equal(rows[0].google_subject, 'google-new-google');
});

test('a sheet response cannot attach to a replacement connection after guest cancel', { timeout: 5000 }, async () => {
  const id = 'cancel-create';
  assert.equal(await connect(id, 'old-create'), 'connected');
  const pause = pauseNextRequest((url) => url.startsWith('https://sheets.googleapis.com/'));
  const pending = handler(id, true, pause.fetch)(post('/api/v2/setup/sheet', { mode: 'create' }));
  try {
    await pause.started;
    assert.equal((await handler(id)(post('/api/v2/setup/cancel'))).status, 200);
    assert.equal(await connect(id, 'new-create'), 'connected');
  } finally { pause.resume(); }
  assert.equal((await pending).status, 409);
  assert.deepEqual(await counts(id), { connections: 1, links: 0 });
});

test('a Picker token refresh that finishes after guest cancel returns no token', { timeout: 5000 }, async () => {
  const id = 'cancel-picker';
  assert.equal(await connect(id, id), 'connected');
  const pause = pauseNextRequest((url) => url === 'https://oauth2.googleapis.com/token');
  const pending = handler(id, true, pause.fetch)(post('/api/v2/google/picker-token'));
  try {
    await pause.started;
    assert.equal((await handler(id)(post('/api/v2/setup/cancel'))).status, 200);
  } finally { pause.resume(); }
  const response = await pending;
  assert.equal(response.status, 409);
  assert.equal((await response.json()).accessToken, undefined);
  assert.deepEqual(await counts(id), { connections: 0, links: 0 });
});
