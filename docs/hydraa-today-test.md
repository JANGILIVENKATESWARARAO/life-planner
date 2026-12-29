# Hydraa on Today: test only

The standard Today Water card uses Hydraa when the planner owner is signed in on `test`. Guest mode and other counters keep the existing planner behavior. Today shows the goal and total for all drinks in Hydraa, with 250 ml per glass equivalent. The standard Water card does not write to the planner sheet when connected to Hydraa. Nothing migrates or deletes past entries.

## Before enabling on test

1. Change the existing owner password first. Do not use a previously disclosed password for an owner connection. Neither sign-in nor password reset code changes in this patch.
2. Keep the Hydraa Sheet restricted. Confirm Hydraa v2 is deployed with its own sync key set in Google Apps Script. The planner will not accept summaries or write to an unprotected script.
3. Set `HYDRAA_SCRIPT_URL` to the existing Apps Script web app `/exec` address and `HYDRAA_SYNC_KEY` to its matching key. Set both only for the `test` branch, as server-side Netlify function settings. Do not add either to client code. `HYDRAA_TIME_ZONE` optionally overrides `Asia/Kolkata`; use the same timezone for the Hydraa Apps Script and your Hydraa device.
4. On `test`, check the total and date, then add a drink you actually want to log. Refresh Hydraa and check the entry. Guest mode should not call the Hydraa endpoint. Do not enable on production as part of this change.

When a write isn't confirmed, the card lets you retry that exact entry using the same ID while the card stays open. If you close or leave the card first, check Hydraa before trying to add the drink again. Edit and remove logged drinks in Hydraa itself. No live writes were made as part of testing the patch.
