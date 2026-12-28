/* Isolation foundation only. The caller supplies a verified Identity user and a database.
 * Browser-supplied user IDs and sheet IDs are never used to select a user's records.
 */
const GOOGLE_ID = /^[\w-]+\.apps\.googleusercontent\.com$/;
const MS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT = /^(organizations|common|consumers|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)$/i;
const ROW_ID = /^[\w-]{1,64}$/;
const TONE = /^[a-z]{1,20}$/;
const response = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { 'Cache-Control': 'no-store', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
});

function cleanSettings(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['googleClientId', 'microsoft'].includes(key))) return null;
  if (typeof body.googleClientId !== 'string') return null;
  const googleClientId = body.googleClientId.trim();
  if (googleClientId && (googleClientId.length > 255 || !GOOGLE_ID.test(googleClientId))) return null;
  if (!Array.isArray(body.microsoft) || body.microsoft.length > 20) return null;
  const ids = new Set();
  const microsoft = [];
  for (const row of body.microsoft) {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Object.keys(row).some((key) => !['id', 'label', 'clientId', 'tenant', 'tone', 'enabled'].includes(key))) return null;
    if (typeof row.id !== 'string' || typeof row.label !== 'string' || typeof row.clientId !== 'string' ||
        typeof row.tenant !== 'string' || typeof row.tone !== 'string' || typeof row.enabled !== 'boolean') return null;
    const item = { id: row.id, label: row.label.trim(), clientId: row.clientId.trim(),
      tenant: row.tenant.trim() || 'organizations', tone: row.tone, enabled: row.enabled };
    if (!ROW_ID.test(item.id) || ids.has(item.id) || item.label.length > 80 ||
        (item.clientId && !MS_ID.test(item.clientId)) || !TENANT.test(item.tenant) || !TONE.test(item.tone)) return null;
    ids.add(item.id);
    microsoft.push(item);
  }
  return { googleClientId, microsoft };
}

export function createPerUserSettingsHandler({ enabled, getIdentity, query, verifyOrigin }) {
  return async function handle(request) {
    if (!enabled(request)) return response(503, { error: 'Per-user settings are not enabled.' });
    if (!['GET', 'PUT'].includes(request.method)) return response(405, { error: 'Not allowed.' });
    if (request.method === 'PUT') {
      try { verifyOrigin(request); } catch { return response(403, { error: 'Not allowed.' }); }
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
        return response(415, { error: 'Expected JSON.' });
      }
    }
    try {
      const identity = await getIdentity();
      if (!identity || typeof identity.id !== 'string' || !identity.id || identity.id.length > 200) {
        return response(401, { error: 'Sign in again.' });
      }
      // This is the verified provider subject, not anything in the URL or request body.
      if (request.method === 'GET') {
        const result = await query(`SELECT a.user_id, s.google_client_id, s.microsoft
          FROM planner_private.accounts a
          LEFT JOIN planner_private.user_settings s ON s.user_id = a.user_id
          WHERE a.identity_subject = $1 AND a.status = 'active'`, [identity.id]);
        const row = result.rows[0];
        if (!row) return response(403, { error: 'This account is not enabled.' });
        return response(200, { settings: row.google_client_id === null ? null : { googleClientId: row.google_client_id, microsoft: row.microsoft } });
      }
      const text = await request.text();
      if (text.length > 20_000) return response(413, { error: 'Settings are too large.' });
      let body;
      try { body = JSON.parse(text); } catch { return response(400, { error: 'Invalid JSON.' }); }
      const clean = cleanSettings(body);
      if (!clean) return response(400, { error: 'These settings are not valid.' });
      const saved = await query(`INSERT INTO planner_private.user_settings (user_id, google_client_id, microsoft)
        SELECT user_id, $2, $3::jsonb FROM planner_private.accounts
        WHERE identity_subject = $1 AND status = 'active'
        ON CONFLICT (user_id) DO UPDATE SET google_client_id = EXCLUDED.google_client_id,
          microsoft = EXCLUDED.microsoft, updated_at = now()
        RETURNING user_id`, [identity.id, clean.googleClientId, JSON.stringify(clean.microsoft)]);
      if (!saved.rows[0]) return response(403, { error: 'This account is not enabled.' });
      return response(204);
    } catch {
      // Never log request data, provider tokens, or database credentials.
      console.error('Per-user settings request failed');
      return response(500, { error: 'Could not load or save your settings.' });
    }
  };
}
