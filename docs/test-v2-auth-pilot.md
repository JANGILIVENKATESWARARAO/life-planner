# Test-v2 sign-in and invite signup

Use the existing `jangililifeplanner` Netlify project only. `master` and `test` do not receive this patch. The pilot uses Netlify Identity on the exact `test-v2` branch URL, not the owner password, Blobs store, database, or Google Sheets connection. The Netlify project still owns a shared Identity directory: this is not a separate Identity tenant.

Before activation, verify that Identity is available on this project, enable or confirm invite-only registration with approval, and verify how an invitation reaches `https://test-v2--jangililifeplanner.netlify.app/setup` without changing production redirects or sending tokens through chat. Do not send invites until the test emails, destination, and invitation wording are approved. If the provider can only direct invites to the main host, stop and fix the invite route before testing registration.

Set `PLANNER_TEST_V2_AUTH_ENABLED=true` and `PLANNER_TEST_V2_EMAILS` (comma-separated approved test email addresses) on **Branch: test-v2 only**, Functions scope, when the prerequisites have been verified. Keep those variables unset elsewhere. The feature stays off without both values; an empty or invalid list does not allow any users. Do not set `PLANNER_V2_ENABLED` on the main project. The app uses Netlify Identity cookies. Any account outside the allowlist cannot use this app’s test session or sign-in endpoints, even if it has an Identity account on the site.

Smoke-test with separate browser profiles. Confirm invitation acceptance, sign-in, reload, sign-out, and blocked unapproved accounts. Confirm the production and test owner flows remain unchanged. Google linking and planner sync remain off on test-v2; use only sample data. None of these live checks are replaced by local mock tests.
