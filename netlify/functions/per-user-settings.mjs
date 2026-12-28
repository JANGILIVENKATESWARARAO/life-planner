import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { createPerUserSettingsHandler } from '../lib/per-user-settings.mjs';

// This endpoint is off until explicitly enabled for the isolated test project.
// It is not wired into the existing single-owner app.
export const config = { path: '/api/v2/settings' };
export default createPerUserSettingsHandler({
  enabled: () => process.env.PLANNER_V2_ENABLED === 'true',
  getIdentity: () => getUser(),
  query: (text, values) => getDatabase().pool.query(text, values),
  verifyOrigin: (request) => verifyRequestOrigin(request),
});
