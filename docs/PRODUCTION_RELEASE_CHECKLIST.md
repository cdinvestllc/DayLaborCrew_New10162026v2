# Production Release Checklist

This checklist is the release gate for TheDayLaborers. Keep the current beta test accounts and their test-only login documentation available throughout beta testing and the final production-validation cycle. **Do not remove the documented test accounts before final production validations are complete.** Immediately after those validations pass, remove the test accounts and delete the test credentials from repository documentation before production go-live. Confirm the accounts cannot authenticate after cleanup.

## Required before production go-live

- [ ] Complete authenticated browser smoke tests for crew, contractor, admin, and super-admin roles using isolated beta fixtures.
- [ ] Complete a Stripe test-mode buyer journey and verify one subscription period is granted per successful payment.
- [ ] Complete a PayPal sandbox buyer journey and verify one subscription period is granted per successful capture.
- [ ] Replay duplicate Stripe webhook deliveries and PayPal capture requests; verify no duplicate entitlement, verification period, job boost, contact unlock, or guest job is granted.
- [ ] Verify Stripe webhook signature handling with valid, invalid, and missing signing secrets against the configured non-production endpoint.
- [ ] Verify payment amount, currency, transaction owner, plan/type, and target/job references for every payment product.
- [ ] Verify guest-job publication, contact unlock, and verified-contractor fulfillment recover safely after transient database failures.
- [ ] Verify role permissions, profile privacy, precise-location visibility, job-address visibility, and WebSocket broadcast payloads.
- [ ] Verify offline/PWA behavior does not cache authenticated or personal API responses.
- [ ] Complete backup and restore drills against a disposable non-production database; document recovery time and rollback steps.
- [ ] Confirm production environment variables and provider credentials are set privately; production Stripe/PayPal credentials must not be used in beta CI.
- [ ] Confirm monitoring, error reporting, email delivery, domain/TLS, CORS origins, rate limits, and admin access recovery.
- [ ] Remove all beta test accounts and test credentials from code, documentation, fixtures, and deployment data; rotate any credential that may have been reused.
- [ ] Run the final production build and security checks after test-account cleanup.
- [ ] Obtain explicit release approval before merging or deploying.

## Current deferred validations

Browser-driven provider approval/capture, live webhook delivery, hosted-beta smoke testing, and backup/restore against the beta host require access to the running environment and are not represented as completed by repository CI.
