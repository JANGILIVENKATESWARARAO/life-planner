/* Per-user guided setup: Google connection, sheet create/link and guest cancel.
 * The user is always resolved on the server from the verified Identity session.
 * The callback additionally requires one-time state bound to an HttpOnly cookie.
 * Browser-supplied user IDs are never used. Tokens are never logged or returned,
 * except a short-lived drive.file access token that Google Picker needs in the browser.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
const SCOPES = ['openid', DRIVE_FILE];
const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const SHEET_ID = /^[A-Za-z0-9_-]{20,200}$/;
const COOKIE = '__Host-lp_setup';
const ATTEMPT_MINUTES = 10;
const KEY_VERSION = 1;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sha256 = (value) => createHash('sha256').update(value).digest();
const noStore = { 'Cache-Control': 'no-store' };

function json(status, body, extra = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status, headers: { ...noStore, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...extra },
  });
}
function redirect(location, extra = {}) {
  return new Response(null, { status: 303, headers: { ...noStore, Location: location, ...extra } });
}
const setCookie = (value) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ATTEMPT_MINUTES * 60}`;
const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
function readCookie(request) {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return '';
}

function key(base64, name) {
  const buf = Buffer.from(base64 ?? '', 'base64');
  if (buf.length !== 32) throw new Error(`${name} must be 32 bytes in base64`);
  return buf;
}
const aad = (userId, subject) => Buffer.from(`lp-sheet-token|v${KEY_VERSION}|${userId}|${subject}`);
export function encryptToken(tokenKey, userId, subject, token) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey, nonce);
  cipher.setAAD(aad(userId, subject));
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { ciphertext, nonce, tag: cipher.getAuthTag() };
}
export function decryptToken(tokenKey, userId, subject, row) {
  const decipher = createDecipheriv('aes-256-gcm', tokenKey, Buffer.from(row.token_nonce));
  decipher.setAAD(aad(userId, subject));
  decipher.setAuthTag(Buffer.from(row.token_tag));
  return Buffer.concat([decipher.update(Buffer.from(row.token_ciphertext)), decipher.final()]).toString('utf8');
}

// Only used on an id_token received directly from Google's token endpoint over TLS.
function idTokenClaims(idToken) {
  const parts = typeof idToken === 'string' ? idToken.split('.') : [];
  if (parts.length !== 3) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
}

export function createPerUserSetupHandler(deps) {
  const { enabled, getIdentity, query, transaction, verifyOrigin, fetch: providerFetch, config, now = () => Date.now() } = deps;

  const http = (url, init) => providerFetch(url, { ...init, signal: AbortSignal.timeout(8_000) });

  // All setup mutations take the same account row lock. Provider requests run
  // outside the transaction; their results must pass a second guarded check.
  function lockedAccount(accountKey, value, missing, work) {
    const column = accountKey === 'subject' ? 'identity_subject' : 'user_id';
    return transaction(async (tx) => {
      const { rows } = await tx(`SELECT user_id FROM planner_private.accounts
        WHERE ${column} = $1 AND status = 'active' FOR UPDATE`, [value]);
      return rows.length ? work(tx, rows[0].user_id) : missing;
    });
  }
  const unavailable = () => json(403, { error: 'This account is not enabled.' });
  const ended = () => json(409, { error: 'Setup changed. Start again.' });

  const settings = () => {
    const origin = new URL(config.siteOrigin).origin;
    return {
      origin,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: `${origin}/api/v2/google/callback`,
      tokenKey: key(config.tokenKey, 'PLANNER_TOKEN_KEY'),
      stateKey: key(config.stateKey, 'PLANNER_STATE_KEY'),
      pickerApiKey: config.pickerApiKey ?? '',
      appId: config.appId ?? '',
    };
  };

  async function account() {
    const identity = await getIdentity();
    if (!identity || typeof identity.id !== 'string' || !identity.id || identity.id.length > 200) return { error: json(401, { error: 'Sign in again.' }) };
    // Identity registration is invite-only, so a verified Identity user gets an account row on first use.
    const { rows } = await query(`INSERT INTO planner_private.accounts (identity_subject) VALUES ($1)
      ON CONFLICT (identity_subject) DO UPDATE SET identity_subject = EXCLUDED.identity_subject
      RETURNING user_id, status`, [identity.id]);
    if (rows[0]?.status !== 'active') return { error: json(403, { error: 'This account is not enabled.' }) };
    return { userId: rows[0].user_id };
  }

  async function connection(userId, run = query) {
    const { rows } = await run(`SELECT connection_id, google_subject, token_ciphertext, token_nonce, token_tag, token_key_version
      FROM planner_private.sheet_google_connections WHERE user_id = $1`, [userId]);
    return rows[0] ?? null;
  }

  async function accessToken(s, userId, row) {
    if (!row || !row.token_ciphertext) return null;
    const refreshToken = decryptToken(s.tokenKey, userId, row.google_subject, row);
    const res = await http(GOOGLE_TOKEN, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: s.clientId, client_secret: s.clientSecret, grant_type: 'refresh_token', refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body.access_token === 'string' ? body.access_token : null;
  }

  async function connectionUnchanged(tx, userId, row) {
    const current = await connection(userId, tx);
    return current?.connection_id === row.connection_id &&
      Buffer.from(current.token_nonce ?? []).equals(Buffer.from(row.token_nonce));
  }

  async function status() {
    const a = await account(); if (a.error) return a.error;
    const { rows } = await query(`SELECT (c.token_ciphertext IS NOT NULL) AS connected, l.spreadsheet_id
      FROM planner_private.accounts x
      LEFT JOIN planner_private.sheet_google_connections c ON c.user_id = x.user_id
      LEFT JOIN planner_private.sheet_links l ON l.user_id = x.user_id
      WHERE x.user_id = $1`, [a.userId]);
    const row = rows[0] ?? {};
    return json(200, { googleConnected: row.connected === true, sheetLinked: !!row.spreadsheet_id, spreadsheetId: row.spreadsheet_id ?? null });
  }

  async function start(s) {
    const a = await account(); if (a.error) return a.error;
    const state = b64url(randomBytes(32));
    const binding = b64url(randomBytes(32));
    const verifier = b64url(createHmac('sha256', s.stateKey).update(`pkce|${state}|${binding}`).digest());
    const started = await lockedAccount('id', a.userId, false, async (tx) => {
      await tx(`UPDATE planner_private.setup_attempts SET status = 'cancelled'
        WHERE user_id = $1 AND status IN ('pending', 'exchanging')`, [a.userId]);
      await tx(`INSERT INTO planner_private.setup_attempts (user_id, state_digest, session_digest, expires_at)
        VALUES ($1, $2, $3, $4)`, [a.userId, sha256(state), sha256(binding), new Date(now() + ATTEMPT_MINUTES * 60_000)]);
      return true;
    });
    if (!started) return unavailable();
    const url = new URL(GOOGLE_AUTH);
    url.search = new URLSearchParams({
      client_id: s.clientId, redirect_uri: s.redirectUri, response_type: 'code', scope: SCOPES.join(' '),
      access_type: 'offline', prompt: 'consent', state,
      code_challenge: b64url(sha256(verifier)), code_challenge_method: 'S256',
    }).toString();
    return json(200, { authorizationUrl: url.toString() }, { 'Set-Cookie': setCookie(binding) });
  }

  async function callback(request, s) {
    // A late callback must not clear a newer attempt's browser cookie.
    const back = (result) => redirect(`${s.origin}/setup?google=${result}`);
    const params = new URL(request.url).searchParams;
    const state = params.get('state') ?? '';
    const binding = readCookie(request);
    if (!state || !binding || state.length > 100 || binding.length > 100) return back('expired');
    // A browser binding does not prove that the planner user is still signed in.
    let identity;
    try { identity = await getIdentity(); } catch { return back('sign-in-required'); }
    if (!identity || typeof identity.id !== 'string' || !identity.id || identity.id.length > 200) {
      return back('sign-in-required');
    }
    const error = params.has('error');
    const code = params.get('code') ?? '';
    const invalid = !code || code.length > 2000;
    const attempt = await lockedAccount('subject', identity.id, null, async (tx, userId) => {
      const { rows } = await tx(`UPDATE planner_private.setup_attempts SET status = $5
        WHERE user_id = $1 AND state_digest = $2 AND session_digest = $3 AND status = 'pending' AND expires_at > $4
        RETURNING attempt_id, user_id`, [userId, sha256(state), sha256(binding), new Date(now()), error || invalid ? 'cancelled' : 'exchanging']);
      return rows[0];
    });
    if (!attempt) return back('expired');
    if (error || invalid) return back(error ? 'cancelled' : 'failed');

    const verifier = b64url(createHmac('sha256', s.stateKey).update(`pkce|${state}|${binding}`).digest());
    const res = await http(GOOGLE_TOKEN, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: s.clientId, client_secret: s.clientSecret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: s.redirectUri }),
    });
    if (!res.ok) return back('failed');
    const token = await res.json();
    const claims = idTokenClaims(token.id_token);
    const scopes = String(token.scope ?? '').split(' ');
    const valid = claims && ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) && claims.aud === s.clientId &&
      typeof claims.sub === 'string' && claims.sub.length > 0 && claims.sub.length <= 255 && Number(claims.exp) * 1000 > now();
    if (!valid || typeof token.refresh_token !== 'string' || !token.refresh_token) return back('failed');
    if (!scopes.includes(DRIVE_FILE)) return back('missing-permission');

    const sealed = encryptToken(s.tokenKey, attempt.user_id, claims.sub, token.refresh_token);
    const result = await lockedAccount('id', attempt.user_id, 'cancelled', async (tx) => {
      const { rows } = await tx(`UPDATE planner_private.setup_attempts SET status = 'completed'
        WHERE attempt_id = $1 AND user_id = $2 AND status = 'exchanging' AND expires_at > $3
        RETURNING attempt_id`, [attempt.attempt_id, attempt.user_id, new Date(now())]);
      if (!rows.length) return 'cancelled';
      const existing = await connection(attempt.user_id, tx);
      if (existing && existing.google_subject !== claims.sub) {
        const linked = await tx('SELECT 1 FROM planner_private.sheet_links WHERE user_id = $1', [attempt.user_id]);
        if (linked.rows.length) return 'different-google-account';
        await tx('DELETE FROM planner_private.sheet_google_connections WHERE user_id = $1', [attempt.user_id]);
      }
      await tx(`INSERT INTO planner_private.sheet_google_connections
          (user_id, google_subject, token_ciphertext, token_nonce, token_tag, token_key_version)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (user_id) DO UPDATE SET token_ciphertext = EXCLUDED.token_ciphertext, token_nonce = EXCLUDED.token_nonce,
          token_tag = EXCLUDED.token_tag, token_key_version = EXCLUDED.token_key_version`,
      [attempt.user_id, claims.sub, sealed.ciphertext, sealed.nonce, sealed.tag, KEY_VERSION]);
      return 'connected';
    });
    return back(result);
  }

  async function pickerToken(s) {
    const a = await account(); if (a.error) return a.error;
    const row = await connection(a.userId);
    const token = await accessToken(s, a.userId, row);
    if (!token) return json(409, { error: 'Connect Google again.' });
    return lockedAccount('id', a.userId, unavailable(), async (tx) => {
      if (!await connectionUnchanged(tx, a.userId, row)) return ended();
      return json(200, { accessToken: token, apiKey: s.pickerApiKey, appId: s.appId, clientId: s.clientId });
    });
  }

  async function link(userId, row, spreadsheetId) {
    return lockedAccount('id', userId, unavailable(), async (tx) => {
      if (!await connectionUnchanged(tx, userId, row)) return ended();
      const { rows } = await tx(`INSERT INTO planner_private.sheet_links (user_id, connection_id, spreadsheet_id)
        VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING spreadsheet_id`, [userId, row.connection_id, spreadsheetId]);
      if (rows[0]) return json(201, { spreadsheetId: rows[0].spreadsheet_id });
      return json(409, { error: 'Could not link this sheet. Check whether a sheet is already linked.' });
    });
  }

  async function sheet(request, s) {
    const a = await account(); if (a.error) return a.error;
    const text = await request.text();
    if (text.length > 2000) return json(413, { error: 'Request is too large.' });
    let body; try { body = JSON.parse(text); } catch { return json(400, { error: 'Invalid JSON.' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'Invalid request.' });
    const linked = await query('SELECT 1 FROM planner_private.sheet_links WHERE user_id = $1', [a.userId]);
    if (linked.rows.length) return json(409, { error: 'You already have a linked sheet.' });
    const row = await connection(a.userId);
    const token = await accessToken(s, a.userId, row);
    if (!token) return json(409, { error: 'Connect Google again.' });
    const current = await lockedAccount('id', a.userId, false, (tx) => connectionUnchanged(tx, a.userId, row));
    if (!current) return ended();
    const auth = { Authorization: `Bearer ${token}` };

    if (body.mode === 'create' && Object.keys(body).length === 1) {
      const res = await http('https://sheets.googleapis.com/v4/spreadsheets', {
        method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ properties: { title: 'Life Planner' } }),
      });
      if (!res.ok) return json(502, { error: 'Google could not create the sheet.' });
      const created = await res.json();
      if (!SHEET_ID.test(created.spreadsheetId ?? '')) return json(502, { error: 'Google could not create the sheet.' });
      return link(a.userId, row, created.spreadsheetId);
    }
    if (body.mode === 'link' && Object.keys(body).length === 2 && typeof body.spreadsheetId === 'string' && SHEET_ID.test(body.spreadsheetId)) {
      // With drive.file, Google only allows files this app created or the user picked in Google Picker.
      const res = await http(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(body.spreadsheetId)}?fields=id,mimeType,trashed,ownedByMe,capabilities/canEdit`, { headers: auth });
      if (!res.ok) return json(403, { error: 'Pick the sheet with Google Picker first.' });
      const file = await res.json();
      if (file.id !== body.spreadsheetId || file.mimeType !== SHEET_MIME || file.trashed === true) return json(400, { error: 'Pick a Google Sheet.' });
      if (file.ownedByMe !== true || file.capabilities?.canEdit !== true) return json(403, { error: 'Pick a sheet that you own.' });
      return link(a.userId, row, body.spreadsheetId);
    }
    return json(400, { error: 'Invalid request.' });
  }

  async function cancel() {
    const a = await account(); if (a.error) return a.error;
    return lockedAccount('id', a.userId, unavailable(), async (tx) => {
      await tx(`UPDATE planner_private.setup_attempts SET status = 'cancelled'
        WHERE user_id = $1 AND status IN ('pending', 'exchanging')`, [a.userId]);
      const linked = await tx('SELECT 1 FROM planner_private.sheet_links WHERE user_id = $1', [a.userId]);
      const setupKept = linked.rows.length > 0;
      if (!setupKept) await tx('DELETE FROM planner_private.sheet_google_connections WHERE user_id = $1', [a.userId]);
      // Do not revoke the Google app grant: another setup can use the same
      // Google account and grant. Dropped credentials are not persisted here.
      return json(200, { mode: 'guest', setupKept }, { 'Set-Cookie': clearCookie });
    });
  }

  return async function handle(request) {
    if (!enabled(request)) return json(503, { error: 'Setup is not enabled.' });
    const path = new URL(request.url).pathname.replace(/\/+$/, '');
    const route = `${request.method} ${path}`;
    try {
      const s = settings();
      if (route === 'GET /api/v2/google/callback') return await callback(request, s);
      if (route === 'GET /api/v2/setup/status') return await status();
      const post = { 'POST /api/v2/google/start': start, 'POST /api/v2/google/picker-token': pickerToken,
        'POST /api/v2/setup/sheet': (x) => sheet(request, x), 'POST /api/v2/setup/cancel': cancel }[route];
      if (!post) return json(404, { error: 'Not found.' });
      try { verifyOrigin(request); } catch { return json(403, { error: 'Not allowed.' }); }
      if (route === 'POST /api/v2/setup/sheet' && !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
        return json(415, { error: 'Expected JSON.' });
      }
      return await post(s);
    } catch {
      // Never log request data, tokens, keys or database details.
      console.error('Per-user setup request failed');
      return json(500, { error: 'Setup failed. Try again.' });
    }
  };
}
