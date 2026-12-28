import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { getDatabase } from '@netlify/database';
import { createPerUserSetupHandler } from '../lib/per-user-setup.mjs';
import { isolatedGoogleEnabled } from '../lib/test-v2-auth-policy.mjs';

// Off unless PLANNER_V2_ENABLED=true on the isolated test project only.
export const config = { path: ['/api/v2/setup/*', '/api/v2/google/*'] };
export default createPerUserSetupHandler({
  enabled: (request) => isolatedGoogleEnabled(request, process.env),
  getIdentity: () => getUser(),
  query: (text, values) => getDatabase().pool.query(text, values),
  transaction: async (work) => {
    const client = await getDatabase().pool.connect();
    let releaseError;
    try {
      await client.query('BEGIN');
      const result = await work((text, values) => client.query(text, values));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError; }
      throw error;
    } finally {
      client.release(releaseError);
    }
  },
  verifyOrigin: (request) => verifyRequestOrigin(request),
  fetch: (url, init) => fetch(url, init),
  config: {
    siteOrigin: process.env.PLANNER_SITE_ORIGIN,
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    tokenKey: process.env.PLANNER_TOKEN_KEY,
    stateKey: process.env.PLANNER_STATE_KEY,
    pickerApiKey: process.env.GOOGLE_PICKER_API_KEY,
    appId: process.env.GOOGLE_APP_ID,
  },
});
