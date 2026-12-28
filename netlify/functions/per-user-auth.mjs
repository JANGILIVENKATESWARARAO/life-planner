import { getUser, login, logout, acceptInvite, verifyRequestOrigin } from '@netlify/identity';
import { createPerUserAuthHandler } from '../lib/per-user-auth.mjs';

const isolatedOrigin = 'https://jangili-life-planner-isolated-test.netlify.app';

export const config = { path: '/api/v2/auth/*' };
export default createPerUserAuthHandler({
  enabled: (request) => process.env.PLANNER_V2_ENABLED === 'true' && new URL(request.url).origin === isolatedOrigin,
  getUser,
  login,
  logout,
  acceptInvite,
  verifyOrigin: (request) => verifyRequestOrigin(request, { allowedOrigins: [isolatedOrigin] }),
});
