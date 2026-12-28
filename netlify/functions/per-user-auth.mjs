import { getUser, login, logout, signup, getSettings, verifyRequestOrigin } from '@netlify/identity';
import { createPerUserAuthHandler } from '../lib/per-user-auth.mjs';

import { createUnifiedAuthPolicy } from '../lib/test-v2-auth-policy.mjs';

const policy = createUnifiedAuthPolicy(process.env);

export const config = { path: '/api/v2/auth/*' };
export default createPerUserAuthHandler({
  ...policy,
  getUser,
  login,
  logout,
  signup,
  getSettings,
  verifyOrigin: (request) => verifyRequestOrigin(request),
});
