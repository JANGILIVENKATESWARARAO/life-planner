import { legacyOwnerOriginAllowed } from '../lib/test-v2-auth-policy.mjs';
import { readJson, reply, sameOrigin, signedIn, store } from '../lib/planner-server.mjs';

/*
 * Connection settings for the signed-in owner, saved once and loaded on every device.
 * These are public client IDs (not secrets). Sign-in tokens never come here.
 * GET /api/config -> { config } (config is null until the first save)
 * PUT /api/config { googleClientId, microsoft: [...] }
 */

export const config = { path: '/api/config' };

const GOOGLE_ID = /^[\w-]+\.apps\.googleusercontent\.com$/;
const MS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT = /^(organizations|common|consumers|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)$/i;
const ROW_ID = /^[\w-]{1,64}$/;
const TONE = /^[a-z]{1,20}$/;

export default async function handler(request) {
  if (!legacyOwnerOriginAllowed(request)) return reply(404, { error: 'Not found.' });
  if (!['GET', 'PUT'].includes(request.method)) return reply(405, { error: 'Not allowed.' });
  if (!sameOrigin(request)) return reply(403, { error: 'Not allowed.' });
  if (!(await signedIn(request))) return reply(401, { error: 'Sign in again.' });
  try {
    if (request.method === 'GET') return reply(200, { config: (await store().get('connections', { type: 'json' })) ?? null });
    const body = await readJson(request);
    const clean = body && cleanConfig(body);
    if (!clean) return reply(400, { error: 'These settings are not valid.' });
    await store().setJSON('connections', { ...clean, updatedAt: new Date().toISOString() });
    return reply(204);
  } catch (error) {
    console.error('planner-config failed', error);
    return reply(500, { error: 'Could not save the settings. Try again.' });
  }
}

function cleanConfig(body) {
  const googleClientId = typeof body.googleClientId === 'string' ? body.googleClientId.trim() : '';
  if (googleClientId && !GOOGLE_ID.test(googleClientId)) return null;
  if (!Array.isArray(body.microsoft) || body.microsoft.length > 20) return null;
  const microsoft = [];
  for (const row of body.microsoft) {
    if (!row || typeof row !== 'object') return null;
    const item = {
      id: String(row.id ?? ''), label: String(row.label ?? '').trim().slice(0, 80), clientId: String(row.clientId ?? '').trim(),
      tenant: String(row.tenant ?? '').trim() || 'organizations', tone: String(row.tone ?? 'teal'), enabled: row.enabled !== false,
    };
    if (!ROW_ID.test(item.id) || (item.clientId && !MS_ID.test(item.clientId)) || !TENANT.test(item.tenant) || !TONE.test(item.tone)) return null;
    microsoft.push(item);
  }
  return { googleClientId, microsoft };
}
