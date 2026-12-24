# Production Release Checklist

This checklist is the release gate for TheDayLaborers. Keep the current beta test accounts and their test-only login documentation available throughout beta testing and the final production-validation cycle. **Do not remove the documented test accounts before final production validations are complete.** Immediately after those validations pass, remove the test accounts and delete the test credentials from repository documentation before production go-live. Confirm the accounts cannot authenticate after cleanup.

## Historical credential exposure — urgent rotation required

A full-history Gitleaks scan identified a historical `backend/.env` entry containing a VAPID private key. The current branch no longer contains that environment file, but removing it from the current tree does not remove it from Git history. Treat that private key as compromised: revoke/replace the VAPID key pair in the private environment configuration, update the public VAPID key served to clients, and plan for push-subscription re-registration. Do not paste replacement keys into GitHub comments or chat.

The same historical environment file contained administrator test-account password values. Keep the beta accounts active as agreed, but change their passwords immediately and update the private test credential store; do not reuse those historical passwords. Review the historical payment-provider test configuration and rotate any credential that was real or reused elsewhere.

Do not mark the history scan as clean, add a suppression for the confirmed credential, or begin production validation until the exposed credentials have been revoked/rotated. A repository-history rewrite is a separate approved operation; current branch work does not rewrite `main` or other refs.

## Dependency remediation notes

The backend JWT implementation has been migrated from `python-jose` to the already-used `PyJWT` package. The former had a critical algorithm-confusion advisory with no fixed upstream release as of this review; the new implementation explicitly restricts decoding to HS256 and requires `exp`, `iat`, `sub`, and `jti` claims. A focused regression test covers round-trip validation and missing-claim rejection.

The public PyPI audit excludes only the private `emergentintegrations` distribution because it is not resolvable from public PyPI. That vendor package still needs its own vendor/SBOM security review; the audit does not certify it.



### Pillow upstream fix not yet published

The dependency audit run on 2026-12-24 could not install the pinned `pillow==13.1.0`: PyPI currently exposes `13.0.0` as the latest released version, while Pillow's upstream release notes still label `13.1.0` as unreleased. Do not pin an unreleased version. `13.0.0` is restored here solely to keep dependency installation reproducible; it remains affected by CVE-2026-137940, so the Python audit must remain a release blocker until the fixed upstream release is published and adopted. Do not suppress this advisory or claim the Python dependency audit is clean. See the upstream Pillow release notes and release tracking issue.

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
