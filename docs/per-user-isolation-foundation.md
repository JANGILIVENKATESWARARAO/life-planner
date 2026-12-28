# Per-user isolation foundation (not a release)

This is an early, disabled backend foundation for the separate `multi-user` test project. It is not sign-up or a completed isolation implementation. Do not merge it to production or enable public registration.

## What exists

- The database migration creates new account, sheet Google connection, sheet link, settings, and setup-attempt tables. It does not migrate or overwrite the existing owner record.
- Constraints stop one sheet from being linked to two accounts and stop a sheet link pointing at a different account's Google connection.
- `/api/v2/settings` is disabled by default. If explicitly enabled, it uses a server-verified Netlify Identity subject to resolve an active account. It rejects browser-supplied user and sheet IDs and selects or updates only that account's settings. It does not return tokens.
- `/api/v2/setup/*` and `/api/v2/google/*` (also off unless `PLANNER_V2_ENABLED=true`) run the guided setup on the server:
  - `GET /api/v2/setup/status`: is Google connected, is a sheet linked (for the signed-in user only).
  - `POST /api/v2/google/start`: returns the Google sign-in link. Uses the per-file `drive.file` scope, PKCE, and a one-time state tied to an HttpOnly cookie. Starting again invalidates prior pending or in-flight Google attempts.
  - `GET /api/v2/google/callback`: requires a verified, active Identity account matching the setup attempt, as well as the state and browser cookie. It checks Google's answer is for this app, then saves the refresh token encrypted (AES-256-GCM, bound to the user and Google account). Replays, old tabs and other accounts are rejected in local tests.
  - `POST /api/v2/google/picker-token`: a short-lived access token for Google Picker. The refresh token never leaves the server.
  - `POST /api/v2/setup/sheet`: `{ "mode": "create" }` makes a new sheet, or `{ "mode": "link", "spreadsheetId": "..." }` links a picked sheet only if Google says the user owns it and can edit it. One sheet per account, one account per sheet.
  - `POST /api/v2/setup/cancel` ("Continue as guest"): invalidates outstanding attempts and removes stored credentials for unfinished setup in one transaction. A finished setup is kept. Google requests run outside the lock: their results are checked again before writing or returning credentials. Cancellation does not revoke the Google app grant or tokens already issued to Picker. If Google already received a create request, a blank sheet may remain in Drive, but the cancelled request cannot link it.
- `tests/isolation/settings.test.mjs` checks the migration and settings handler using local PGlite PostgreSQL and a mock Identity provider. It is not an end-to-end test or verification of Netlify's Identity integration.

## What is not implemented

- No sign-up or invite handling UI, account provisioning, password migration or recovery migration.
- No sign-in/sign-up screens, setup guide screens or Picker UI yet. No server-side sheet sync yet.
- The existing client and legacy endpoints are still single-owner and must not be treated as multi-user safe.
- The future setup UI must discard stale responses when switching to guest and wait for server cancellation confirmation before claiming a clean stop. Test concurrent requests on deployed Netlify/PostgreSQL before enabling the feature.
- No automatic copying of the current sheet or owner into the new database. Existing production data remains untouched by this code.
- The database does not independently enforce row-level per-user security; this foundation relies on authenticated and scoped server queries. Production needs an independently reviewed authorization boundary and a non-superuser/RLS strategy before enabling multi-user access.

The test project's database and Identity are separate from the existing production project. Keep the test project private, registration invite-only, and `PLANNER_V2_ENABLED` unset while this work is incomplete. Do not connect real planner sheets. Netlify Database consumes credits. Identity's real cookies and runtime must be tested on Netlify, not assumed from mocked local tests.

## Environment variables (isolated test site only)

`PLANNER_V2_ENABLED=true`, `PLANNER_SITE_ORIGIN` (the site URL), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_PICKER_API_KEY`, `GOOGLE_APP_ID` (Google project number), and two random 32-byte base64 keys: `PLANNER_TOKEN_KEY` and `PLANNER_STATE_KEY`. Mark the secret ones as secret and give them the Functions scope only. Never reuse production values.

`tests/isolation/setup.test.mjs` uses mock Identity and Google: missing, unavailable, disabled or wrong-account Identity; wrong cookie; replay; old tab; missing permission; another app's token; guest cancellation before and during a Google exchange, sheet creation, or Picker refresh; a newer connection winning over an earlier exchange; linking someone else's or an unpicked sheet; and one-sheet-per-account. Interleaved requests use controlled mock Google responses and an embedded PGlite test database. Real Google, Netlify, and PostgreSQL concurrency across independent connections are not tested.

## Local checks

Run `npm install` to update the lockfile and install the newly declared test/runtime packages, then run `npm run test:isolation`. Run the full Angular tests and production build as well. `package-lock.json` was not regenerated in the network-restricted preparation environment.
