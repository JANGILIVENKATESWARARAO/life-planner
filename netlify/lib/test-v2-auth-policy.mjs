export const testV2Origin = 'https://test-v2--jangililifeplanner.netlify.app';
const isolatedOrigin = 'https://jangili-life-planner-isolated-test.netlify.app';
const legacyOrigins = new Set([
  'https://jangililifeplanner.netlify.app',
  'https://test--jangililifeplanner.netlify.app',
]);
const normalize = (email) => typeof email === 'string' ? email.trim().toLowerCase() : '';

export function legacyOwnerOriginAllowed(request) {
  return legacyOrigins.has(new URL(request.url).origin);
}

export function isolatedGoogleEnabled(request, env) {
  return env.PLANNER_V2_ENABLED === 'true' && new URL(request.url).origin === isolatedOrigin;
}

export function createTestAuthPolicy(env) {
  const allowed = new Set((env.PLANNER_TEST_V2_EMAILS ?? '').split(',').map(normalize)
    .filter((email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)));
  function isAllowedEmail(request, email) {
    const origin = new URL(request.url).origin;
    return origin === isolatedOrigin || (origin === testV2Origin && allowed.has(normalize(email)));
  }
  return {
    enabled: (request) => isolatedGoogleEnabled(request, env) ||
      (new URL(request.url).origin === testV2Origin && env.PLANNER_TEST_V2_AUTH_ENABLED === 'true' && allowed.size > 0),
    isAllowedEmail,
    isAllowedUser: (request, user) => !!user?.id && isAllowedEmail(request, user.email),
  };
}
