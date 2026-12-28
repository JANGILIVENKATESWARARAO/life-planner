import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createPerUserSettingsHandler } from '../../netlify/lib/per-user-settings.mjs';

let db;
let alice;
let bob;
let aliceConnection;
let bobConnection;
const mailOrigin = 'https://isolated.example';
const clean = (id) => ({ googleClientId: `${id}.apps.googleusercontent.com`, microsoft: [] });
const query = (text, values = []) => db.query(text, values);
const handlerFor = (id, enabled = true) => createPerUserSettingsHandler({
  enabled: () => enabled,
  getIdentity: async () => id ? { id } : null,
  query,
  verifyOrigin: (request) => { if (request.headers.get('origin') !== mailOrigin) throw Error('origin'); },
});
const request = (method, body, origin = mailOrigin) => new Request(`${mailOrigin}/api/v2/settings`, {
  method, headers: { origin, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

before(async () => {
  db = await PGlite.create();
  await db.exec(await readFile(new URL('../../netlify/database/migrations/20261228110000_create_per_user_isolation.sql', import.meta.url), 'utf8'));
  alice = (await query("INSERT INTO planner_private.accounts(identity_subject) VALUES ('identity-alice') RETURNING user_id")).rows[0].user_id;
  bob = (await query("INSERT INTO planner_private.accounts(identity_subject) VALUES ('identity-bob') RETURNING user_id")).rows[0].user_id;
  aliceConnection = (await query("INSERT INTO planner_private.sheet_google_connections(user_id, google_subject) VALUES ($1, 'google-alice') RETURNING connection_id", [alice])).rows[0].connection_id;
  bobConnection = (await query("INSERT INTO planner_private.sheet_google_connections(user_id, google_subject) VALUES ($1, 'google-bob') RETURNING connection_id", [bob])).rows[0].connection_id;
});
after(async () => { if (db) await db.close(); });

test('requires enabled API, signed-in Identity and an active account', async () => {
  assert.equal((await handlerFor('identity-alice', false)(request('GET'))).status, 503);
  assert.equal((await handlerFor(null)(request('GET'))).status, 401);
  assert.equal((await handlerFor('not-invited')(request('GET'))).status, 403);
  await query("INSERT INTO planner_private.accounts(identity_subject,status) VALUES ('disabled','disabled')");
  assert.equal((await handlerFor('disabled')(request('GET'))).status, 403);
});

test('each signed-in user can read and update only their own settings', async () => {
  const a = handlerFor('identity-alice');
  const b = handlerFor('identity-bob');
  assert.equal((await a(request('PUT', clean('alice')))).status, 204);
  let res = await b(request('GET'));
  assert.deepEqual(await res.json(), { settings: null });
  assert.equal((await b(request('PUT', clean('bob')))).status, 204);
  assert.equal((await a(request('PUT', { ...clean('attacker'), userId: bob }))).status, 400);
  assert.equal((await a(request('PUT', { ...clean('attacker'), spreadsheetId: 'SomeOtherSheet_123456789' }))).status, 400);
  res = await a(request('GET'));
  assert.deepEqual((await res.json()).settings, clean('alice'));
  res = await b(request('GET'));
  assert.deepEqual((await res.json()).settings, clean('bob'));
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('rejects cross-origin writes and invalid, oversized or unexpected fields', async () => {
  const a = handlerFor('identity-alice');
  assert.equal((await a(request('PUT', clean('evil'), 'https://attacker.invalid'))).status, 403);
  assert.equal((await a(request('PUT', { googleClientId: 'not-an-id', microsoft: [] }))).status, 400);
  assert.equal((await a(request('PUT', { googleClientId: 123, microsoft: [] }))).status, 400);
  assert.equal((await a(request('PUT', { ...clean('alice'), accessToken: 'do-not-store' }))).status, 400);
  assert.equal((await a(request('PUT', { googleClientId: '', microsoft: Array(21).fill({}) }))).status, 400);
  assert.equal((await a(request('PUT', { googleClientId: 'a'.repeat(20_001), microsoft: [] }))).status, 413);
});

test('database forbids cross-user connections and duplicate sheet claims', async () => {
  await query('INSERT INTO planner_private.sheet_links(user_id,connection_id,spreadsheet_id) VALUES ($1,$2,$3)', [alice, aliceConnection, 'SheetA_abcdefghijklmnop']);
  await assert.rejects(query('INSERT INTO planner_private.sheet_links(user_id,connection_id,spreadsheet_id) VALUES ($1,$2,$3)', [bob, aliceConnection, 'SheetB_abcdefghijklmnop']));
  await assert.rejects(query('INSERT INTO planner_private.sheet_links(user_id,connection_id,spreadsheet_id) VALUES ($1,$2,$3)', [bob, bobConnection, 'SheetA_abcdefghijklmnop']));
  await query('INSERT INTO planner_private.sheet_links(user_id,connection_id,spreadsheet_id) VALUES ($1,$2,$3)', [bob, bobConnection, 'SheetB_abcdefghijklmnop']);
  await assert.rejects(query('UPDATE planner_private.sheet_google_connections SET token_ciphertext = $1 WHERE user_id = $2', [Buffer.from('not-an-encrypted-token'), alice]));
  assert.equal((await query('SELECT count(*)::integer AS n FROM planner_private.sheet_links')).rows[0].n, 2);
});
