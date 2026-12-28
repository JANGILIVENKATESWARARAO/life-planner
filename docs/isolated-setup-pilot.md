# Private invite and Google setup pilot

This patch does not enable the feature, send invitations, add Google test users, or touch the original planner. The isolated host shows a separate setup screen for existing invite-only Identity users. With the flag unset, it only offers guest sample data. The sign-in, invitation and sign-out endpoints also check the exact isolated site origin.

The private pilot covers accepting an Identity email invitation, signing in, connecting a test Google account, creating a blank test sheet, and switching to sample data. Public signup, the Picker screen for existing sheets, and writing planner data to Google Sheets are not part of this patch. Passwords and invite tokens go to Netlify Identity only and are not saved by the planner.

## Before enabling the flag on the isolated test site

1. Regenerate `package-lock.json` with `npm install` in a network-enabled checkout. Run `npm run build`, `npm test -- --watch=false` and `npm run test:isolation`. The server tests use mock providers; they do not verify live Identity cookies or the Angular build.
2. Verify the isolated site still uses Netlify Login for access and invite-only Identity registration. Confirm the database migration ran on the isolated database and verify the Google settings against `per-user-isolation-foundation.md`.
3. Add only approved test users to both Netlify Identity and Google OAuth's test list. Keep secrets Functions-only, and leave the flag unset on other deployments. Do not reuse any owner credentials or sheets.
4. Verify the invitation email opens the isolated site, accepts a new password, starts a session, and removes the token fragment from the browser address. Verify a fresh sign-in and sign-out with the two test accounts separately.
5. Create a fresh blank sheet with each approved Google test account and verify only the linked account's sheet is returned by setup status. Use separate browser profiles. Exercise delayed Google callbacks and cancellation with real providers and separate database connections. Verify that production and the original test site are unchanged.

Do not consider isolation proven by the mock tests or use real planner sheets during this pilot.
