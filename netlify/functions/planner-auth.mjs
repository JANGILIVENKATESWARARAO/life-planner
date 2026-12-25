import { login, logout, verifyRequestOrigin } from '@netlify/identity';

const reply = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
const normalize = (value) => String(value ?? '').trim().toLowerCase();

export default async function (request) {
  const username = normalize(process.env.PLANNER_OWNER_USERNAME);
  const email = normalize(process.env.PLANNER_OWNER_EMAIL);
  if (request.method !== 'POST') return reply(405);
  try { verifyRequestOrigin(request); } catch { return reply(403); }
  if (!username || !email) return reply(503);
  let payload;
  try { payload = await request.json(); } catch { return reply(400); }
  if (!payload || typeof payload !== 'object') return reply(400);
  if (payload.action === 'logout') {
    try { await logout(); return reply(204); } catch { return reply(503); }
  }
  if (payload.action !== 'login') return reply(400);
  if (typeof payload.username !== 'string' || payload.username.length > 128 ||
      normalize(payload.username) !== username || typeof payload.password !== 'string' ||
      !payload.password || payload.password.length > 1024) return reply(401);
  try {
    await login(email, payload.password);
    return reply(204);
  } catch { return reply(401); }
}
