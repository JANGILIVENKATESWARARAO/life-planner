import { signedIn } from '../lib/planner-server.mjs';
import { createHydraaTodayHandler } from '../lib/hydraa-today.mjs';

export const config = { path: '/api/hydraa/today' };
export default createHydraaTodayHandler({ env: process.env, signedIn });
