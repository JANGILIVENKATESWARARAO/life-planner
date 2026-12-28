export const testV2Origin = 'https://test-v2--jangililifeplanner.netlify.app';
const isolatedOrigin = 'https://jangili-life-planner-isolated-test.netlify.app';
const legacyOrigins = new Set([
  'https://jangililifeplanner.netlify.app',
  'https://test--jangililifeplanner.netlify.app',
]);
export function legacyOwnerOriginAllowed(request) {
  return legacyOrigins.has(new URL(request.url).origin);
}

export function isolatedGoogleEnabled(request, env) {
  return env.PLANNER_V2_ENABLED === 'true' && new URL(request.url).origin === isolatedOrigin;
}

// One policy for all environments. Each deploy explicitly supplies its own
// exact URL and enable flags; an absent or malformed setting fails closed.
export function createUnifiedAuthPolicy(env) {
  let configuredOrigin = '';
  try {
    const url = new URL(env.PLANNER_AUTH_ORIGIN ?? '');
    if (url.protocol === 'https:' && url.href === `${url.origin}/`) configuredOrigin = url.origin;
  } catch { /* no auth until configured */ }
  const matches = (request) => !!configuredOrigin && new URL(request.url).origin === configuredOrigin;
  return {
    enabled: (request) => env.PLANNER_AUTH_ENABLED === 'true' && matches(request),
    signupEnabled: (request) => env.PLANNER_SIGNUP_ENABLED === 'true' && matches(request),
    isAllowedUser: (request, user) => matches(request) && typeof user?.id === 'string' && !!user.id,
  };
}
