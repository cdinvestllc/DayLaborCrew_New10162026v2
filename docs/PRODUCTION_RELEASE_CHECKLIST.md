# Production Release Checklist

This checklist is the release gate for TheDayLaborers. Keep the current beta test accounts and their test-only login documentation available throughout beta testing and the final production-validation cycle. **Do not remove the documented test accounts before final production validations are complete.** Immediately after those validations pass, remove the test accounts and delete the test credentials from repository documentation before production go-live. Confirm the accounts cannot authenticate after cleanup.

## Historical credential exposure — rotation reported; history cleanup pending

A full-history Gitleaks scan identified a historical `backend/.env` entry containing a VAPID private key and administrator test-account password values. The user has reported that the VAPID keys have been updated and passwords changed. Do not request or record replacement values in chat, GitHub comments, source files, or this checklist.

**Operational verification remains open:** no successful push notification has yet been delivered and verified using the new VAPID pair. The old key is therefore treated as compromised, and this checklist does not mark push delivery as validated. The full-history scan on 2026-12-24 still reports one finding at the historical `backend/.env` entry in commit `d4380adece23170ff3ed7cea82e8889ab9de35d7`. Do not suppress this finding. Keep beta test accounts active through final production validations as agreed.

After an actual push notification succeeds, finalize the history-remediation plan, preserve a recoverable backup/ref map, coordinate the rewrite on the development branch, and rerun the full-history scan. Do not rewrite `main`, merge PR #1, or force-push any branch without the separately approved remediation operation.

## Dependency remediation notes

The backend JWT implementation has been migrated from `python-jose` to the already-used `PyJWT` package. The former had a critical algorithm-confusion advisory with no fixed upstream release as of this review; the new implementation explicitly restricts decoding to HS256 and requires `exp`, `iat`, `sub`, and `jti` claims. A focused regression test covers round-trip validation and missing-claim rejection.

The public PyPI audit excludes only the private `emergentintegrations` distribution because it is not resolvable from public PyPI. That vendor package still needs its own vendor/SBOM security review; the audit does not certify it.



### Pillow dependency removed pending verified need

A source scan of all 28 Python files in the development branch found no Pillow imports or usage. The direct `pillow==13.0.0` pin was removed rather than keeping an unused vulnerable package or pinning an unreleased version. CI run 51566389472 subsequently completed the Python dependency audit with **no known vulnerabilities**, confirming Pillow is not being installed transitively by the remaining public requirements. The private `emergentintegrations` package remains outside the public PyPI audit and still needs vendor/SBOM review.

### Frontend dependency remediation

The frontend dependency metadata now classifies `react-scripts` as build-only (`devDependencies`) and removes the unused direct Zod dependency. CI regenerates and commits the npm lockfile on the development branch, then runs a production-only audit and a full-tree audit. Earlier CI run 51566389472 reported **0 production-only vulnerabilities** and a successful production build. The latest completed audit (run 51569007406, 2026-12-24) reports **39 full-tree advisories** (9 low, 11 moderate, 19 high); the reported vulnerable packages are marked development-only in the lockfile and are rooted largely in CRA/react-scripts 5, Jest, Webpack, Workbox, and legacy SVGO dependencies. npm's forced recommendation would replace `react-scripts` with `0.0.0`, so it was not used. A same-major ESLint update and semver-compatible lockfile updates have been applied on the development branch; a `websocket-driver` override was also added. The latest full audit still fails. The remaining dev-tool advisories require a controlled migration away from the legacy CRA toolchain or individually validated transitive overrides. The full dependency audit remains a release blocker until that work is completed or the risk is formally accepted.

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
