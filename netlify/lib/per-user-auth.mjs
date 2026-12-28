const prefix = '/api/v2/auth/';
const bodyLimit = 8_192;

function reply(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
  });
}

async function readJson(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > bodyLimit) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      text += decoder.decode(value, { stream: true });
    }
    return { value: JSON.parse(text + decoder.decode()) };
  } catch {
    await reader.cancel().catch(() => {});
    return null;
  } finally {
    reader.releaseLock();
  }
}

function readCredentials(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 2 || typeof body.email !== 'string' || typeof body.password !== 'string') return null;
  const email = body.email.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !body.password || body.password.length > 1024) return null;
  // Passwords are opaque. Do not trim, store or log them.
  return { email, password: body.password };
}

export function createPerUserAuthHandler({ enabled, getUser, login, logout, acceptInvite, verifyOrigin,
  isAllowedEmail = () => true, isAllowedUser = (_request, user) => !!user?.id }) {
  // Identity can set a cookie before our allowlist check. Discard that session
  // on rejection, and recheck the allowlist independently on every session read.
  async function authorized(request, user) {
    if (!user?.id) return false;
    if (isAllowedUser(request, user)) return true;
    await logout();
    return false;
  }

  return async (request) => {
    if (!enabled(request)) return reply(503, { error: 'Test sign-in is not enabled.' });
    const path = new URL(request.url).pathname;
    if (!path.startsWith(prefix)) return reply(404);
    const action = path.slice(prefix.length);
    if (!['session', 'sign-in', 'sign-out', 'accept-invite'].includes(action)) return reply(404);
    if (request.method !== (action === 'session' ? 'GET' : 'POST')) return reply(405);

    if (action !== 'session') {
      try { verifyOrigin(request); } catch { return reply(403, { error: 'Not allowed.' }); }
    }
    if (action === 'session') {
      try {
        const user = await getUser();
        return reply(200, { signedIn: isAllowedUser(request, user) });
      } catch {
        return reply(503, { error: 'Could not check your session. Try again.' });
      }
    }
    if (action === 'sign-out') {
      try { await logout(); return reply(204); }
      catch { return reply(503, { error: 'Could not sign out. Try again.' }); }
    }

    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
      return reply(415, { error: 'Expected JSON.' });
    }
    const data = await readJson(request);
    if (data?.tooLarge) return reply(413, { error: 'Request is too large.' });
    if (action === 'accept-invite') {
      const body = data?.value;
      if (!body || Object.keys(body).length !== 2 || typeof body.token !== 'string' ||
          !/^[A-Za-z0-9._~-]{8,2048}$/.test(body.token) || typeof body.password !== 'string' ||
          body.password.length < 8 || body.password.length > 1024) {
        return reply(400, { error: 'Open a valid invitation and enter a password of at least 8 characters.' });
      }
      try {
        if (await authorized(request, await getUser())) return reply(409, { error: 'Sign out before accepting an invitation.' });
        if (await authorized(request, await acceptInvite(body.token, body.password))) return reply(204);
      } catch (error) {
        if (error?.status === 429) return reply(429, { error: 'Too many attempts. Try again later.' });
        if (error?.status >= 500) return reply(503, { error: 'Invitation service is unavailable. Try again.' });
      }
      return reply(400, { error: 'Could not accept the invitation. Check the link or ask for a new one.' });
    }
    const credentials = readCredentials(data?.value);
    if (!credentials) return reply(400, { error: 'Enter a valid email and password.' });
    const denied = () => reply(401, { error: 'Could not sign in. Check your details or accept your invitation first.' });
    if (!isAllowedEmail(request, credentials.email)) return denied();
    try {
      const user = await login(credentials.email, credentials.password);
      if (await authorized(request, user)) return reply(204);
    } catch (error) {
      // Never forward provider messages, which may reveal whether an account exists.
      if (error?.status === 429) return reply(429, { error: 'Too many attempts. Try again later.' });
      if (error?.status >= 500) return reply(503, { error: 'Sign-in is unavailable. Try again.' });
    }
    return denied();
  };
}
