import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getStore } from '@netlify/blobs';

/*
 * Shared server helpers for the planner owner account.
 * Everything private (password hash, reset codes, session key, saved client IDs)
 * lives in Netlify Blobs on the server. Nothing secret is sent to the browser.
 */

const scryptAsync = promisify(scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const COOKIE = 'lp_session';
const SESSION_DAYS = 14;

/** One store, strongly consistent, so a new password works at once. */
export const store = () => getStore({ name: 'planner-owner', consistency: 'strong' });

const env = (name) => String(process.env[name] ?? '').trim();
export const normalize = (value) => String(value ?? '').trim().toLowerCase();

export function reply(status, body, headers = {}) {
  const extra = { 'Cache-Control': 'no-store', ...headers };
  if (body === undefined) return new Response(null, { status, headers: extra });
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });
}

/** Only accept writes sent by this site, never by another website. */
export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return request.method === 'GET';
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export async function readJson(request) {
  const text = await request.text();
  if (text.length > 20_000) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ owner */

/**
 * The owner record. The first time, it is built from the PLANNER_OWNER_* settings in Netlify.
 * After the first sign-in or password reset, only the saved hash is used.
 */
export async function owner() {
  const saved = await store().get('owner', { type: 'json' });
  if (saved && saved.username && saved.email && saved.hash && saved.salt) return { ...saved, saved: true };
  const username = env('PLANNER_OWNER_USERNAME');
  const email = env('PLANNER_OWNER_EMAIL');
  const password = env('PLANNER_OWNER_PASSWORD');
  if (!username || !email) return null;
  return { username, email, initialPassword: password, version: 1, saved: false };
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url');
  const hash = (await scryptAsync(password, salt, 64, SCRYPT)).toString('base64url');
  return { salt, hash };
}

export async function checkPassword(record, password) {
  if (!record.saved) {
    if (!record.initialPassword) return false;
    return safeEqual(sha(record.initialPassword), sha(password));
  }
  const hash = await scryptAsync(password, record.salt, 64, SCRYPT);
  return safeEqual(hash, Buffer.from(record.hash, 'base64url'));
}

export async function savePassword(record, password) {
  const { salt, hash } = await hashPassword(password);
  const next = {
    username: record.username, email: record.email, salt, hash,
    version: (Number(record.version) || 1) + 1, updatedAt: new Date().toISOString(),
  };
  await store().setJSON('owner', next);
  return { ...next, saved: true };
}

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 128) return 'Use 128 characters or fewer.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Use at least one letter and one number.';
  return '';
}

/* --------------------------------------------------------------- sessions */

/** A random signing key, made once and kept on the server. */
async function sessionKey() {
  const fixed = env('SESSION_SECRET');
  if (fixed.length >= 32) return fixed;
  const kept = await store().get('session-key', { type: 'text' });
  if (kept) return kept;
  const made = randomBytes(48).toString('base64url');
  await store().set('session-key', made);
  return made;
}

const sign = (key, text) => createHmac('sha256', key).update(text).digest('base64url');

export async function sessionCookie(record) {
  const payload = Buffer.from(JSON.stringify({
    u: normalize(record.username), v: Number(record.version) || 1, exp: Date.now() + SESSION_DAYS * 86_400_000,
  })).toString('base64url');
  const value = `${payload}.${sign(await sessionKey(), payload)}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86_400}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** The signed-in owner, or null. A password reset ends every older session. */
export async function signedIn(request) {
  const cookie = (request.headers.get('cookie') ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
  if (!cookie) return null;
  const [payload, signature] = cookie.slice(COOKIE.length + 1).split('.');
  if (!payload || !signature) return null;
  if (!safeEqual(Buffer.from(sign(await sessionKey(), payload)), Buffer.from(signature))) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || Number(data.exp) < Date.now()) return null;
  const record = await owner();
  if (!record || normalize(record.username) !== data.u || (Number(record.version) || 1) !== Number(data.v)) return null;
  return record;
}

/* ---------------------------------------------------------------- helpers */

export const sha = (text) => createHash('sha256').update(String(text)).digest();

export function safeEqual(a, b) {
  return a.length === b.length && timingSafeEqual(a, b);
}
