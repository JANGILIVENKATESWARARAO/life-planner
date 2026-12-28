import { randomBytes, randomInt } from 'node:crypto';
import nodemailer from 'nodemailer';
import {
  checkPassword, clearCookie, normalize, owner, passwordProblem, readJson, reply, safeEqual, sameOrigin,
  savePassword, sessionCookie, sha, signedIn, store,
} from '../lib/planner-server.mjs';

/*
 * Owner sign-in for Life Planner.
 * GET  /api/auth                      -> { username } when signed in, else 401
 * POST /api/auth { action: 'login', username, password }
 * POST /api/auth { action: 'logout' }
 * POST /api/auth { action: 'forgot', email }              -> sends a 6-digit code, only to the account email
 * POST /api/auth { action: 'reset', email, code, password } -> sets the new password and signs in
 */

const LOCK_AFTER = 5;
const LOCK_FOR = 15 * 60_000;
const CODE_LIFE = 10 * 60_000;
const CODE_TRIES = 5;
const RESEND_AFTER = 60_000;
const SENDS_PER_HOUR = 5;

export const config = { path: '/api/auth' };

export default async function handler(request) {
  if (request.method === 'GET') {
    const record = await signedIn(request);
    return record ? reply(200, { username: record.username }) : reply(401, { error: 'Not signed in.' });
  }
  if (request.method !== 'POST') return reply(405, { error: 'Not allowed.' });
  if (!sameOrigin(request)) return reply(403, { error: 'Not allowed.' });
  const body = await readJson(request);
  if (!body) return reply(400, { error: 'The request was not readable.' });
  try {
    switch (body.action) {
      case 'login': return await login(body);
      case 'logout': return reply(204, undefined, { 'Set-Cookie': clearCookie() });
      case 'forgot': return await forgot(body);
      case 'reset': return await reset(body);
      default: return reply(400, { error: 'Unknown action.' });
    }
  } catch (error) {
    console.error('planner-auth failed', error);
    return reply(500, { error: 'Something went wrong on the server. Try again.' });
  }
}

async function login(body) {
  const record = await owner();
  if (!record) return reply(503, { error: 'Sign-in is not set up on the server yet.' });
  const lock = (await store().get('login-lock', { type: 'json' })) ?? { fails: 0, until: 0 };
  if (Number(lock.until) > Date.now()) return reply(429, { error: 'Too many wrong tries. Wait 15 minutes, or reset your password.' });
  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const ok = username.length <= 128 && password.length > 0 && password.length <= 1024
    && normalize(username) === normalize(record.username) && await checkPassword(record, password);
  if (!ok) {
    const fails = (Number(lock.fails) || 0) + 1;
    await store().setJSON('login-lock', fails >= LOCK_AFTER ? { fails: 0, until: Date.now() + LOCK_FOR } : { fails, until: 0 });
    return reply(401, { error: 'Username or password is incorrect.' });
  }
  await store().delete('login-lock');
  // The first sign-in moves the starting password from Netlify settings into a secure hash.
  const current = record.saved ? record : await savePassword(record, password);
  return reply(200, { username: current.username }, { 'Set-Cookie': await sessionCookie(current) });
}

async function forgot(body) {
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Enter a valid email address.' });
  const sends = (await store().get('reset-sends', { type: 'json' })) ?? { last: 0, hourStart: 0, count: 0 };
  const now = Date.now();
  if (now - Number(sends.last) < RESEND_AFTER) return reply(429, { error: 'Wait a minute before asking for another code.' });
  const hourStart = now - Number(sends.hourStart) > 3_600_000 ? now : Number(sends.hourStart);
  const count = hourStart === now ? 0 : Number(sends.count) || 0;
  if (count >= SENDS_PER_HOUR) return reply(429, { error: 'Too many codes this hour. Try again later.' });
  await store().setJSON('reset-sends', { last: now, hourStart, count: count + 1 });

  const record = await owner();
  // Only the email saved on the account ever gets a code. The answer is the same either way.
  if (record && normalize(email) === normalize(record.email)) {
    const gmailUser = String(process.env.GMAIL_USER ?? '').trim();
    const gmailPassword = String(process.env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
    if (!gmailUser || !gmailPassword) return reply(503, { error: 'Email sending is not set up on the server yet.' });
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const salt = randomBytes(16).toString('base64url');
    await store().setJSON('reset-code', { hash: sha(`${salt}:${code}`).toString('base64url'), salt, exp: now + CODE_LIFE, tries: 0 });
    const transport = nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailPassword } });
    await transport.sendMail({
      from: `Life Planner <${gmailUser}>`,
      to: record.email,
      subject: `Your Life Planner code: ${code}`,
      text: `Your Life Planner password reset code is ${code}.\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this email. Your password has not changed.`,
      html: `<div style="font-family:Inter,Arial,sans-serif;font-size:16px;line-height:1.5"><p>Your Life Planner password reset code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It works for 10 minutes. If you did not ask for it, you can ignore this email. Your password has not changed.</p></div>`,
    });
  }
  return reply(202, { message: 'If this email matches your account, a 6-digit code is on its way. Check your inbox and spam folder.' });
}

async function reset(body) {
  const email = typeof body.email === 'string' ? body.email : '';
  const code = typeof body.code === 'string' ? body.code.replace(/\s+/g, '') : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const problem = passwordProblem(password);
  if (problem) return reply(400, { error: problem });
  const record = await owner();
  const saved = await store().get('reset-code', { type: 'json' });
  if (!record || !saved || Number(saved.exp) < Date.now()) {
    if (saved) await store().delete('reset-code');
    return reply(400, { error: 'This code has expired. Ask for a new one.' });
  }
  const right = /^\d{6}$/.test(code) && normalize(email) === normalize(record.email)
    && safeEqual(sha(`${saved.salt}:${code}`), Buffer.from(String(saved.hash), 'base64url'));
  if (!right) {
    const tries = (Number(saved.tries) || 0) + 1;
    if (tries >= CODE_TRIES) {
      await store().delete('reset-code');
      return reply(400, { error: 'Too many wrong codes. Ask for a new one.' });
    }
    await store().setJSON('reset-code', { ...saved, tries });
    return reply(400, { error: 'The email or code is not right.' });
  }
  await store().delete('reset-code');
  await store().delete('login-lock');
  const updated = await savePassword(record, password);
  return reply(200, { username: updated.username }, { 'Set-Cookie': await sessionCookie(updated) });
}
