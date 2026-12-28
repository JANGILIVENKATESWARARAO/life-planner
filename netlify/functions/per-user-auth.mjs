import { getUser, login, logout, acceptInvite, verifyRequestOrigin } from '@netlify/identity';
import { createPerUserAuthHandler } from '../lib/per-user-auth.mjs';

import { createTestAuthPolicy } from '../lib/test-v2-auth-policy.mjs';

const policy = createTestAuthPolicy(process.env);

export const config = { path: '/api/v2/auth/*' };
export default createPerUserAuthHandler({
  ...policy,
  getUser,
  login,
  logout,
  acceptInvite,
  verifyOrigin: (request) => verifyRequestOrigin(request),
});
