# MVP Publish and Payment Readiness

Last reviewed: 2026-12-25
Repository: `cdinvestllc/DayLaborCrew_New10162026v2`
Release scope: limited MVP beta-to-public launch; not the full v1 roadmap.

## Release decision

**Do not publish to the public or enable live money collection yet.** The code has substantial automated security, dependency, payment-safety, and frontend validation, but live runtime and provider acceptance have not been verified.

## Verified complete

- [x] Vite production build and committed frontend lockfile validation.
- [x] Frontend npm audit: production and full dependency audit passed in the latest successful workflow.
- [x] Python dependency audit passed.
- [x] Backend Python syntax check passed.
- [x] Isolated backend/payment regression suite passed in earlier runs (44 tests); latest run 303 was still running at the last status check.
- [x] Role/privacy regression tests added for crew search/detail, profile masking, job ownership, staff guard, and stale/inactive tokens.
- [x] Payment safety logic and isolated tests cover Stripe signature handling, duplicate/retry behavior, PayPal ownership/amount/currency/reference checks, and idempotent fulfillment.
- [x] Frontend routes, AdminDashboard features, and map dependencies are split into lazy-loaded chunks.
- [x] Vite CI bundle budgets added for AdminDashboard shell, MapLibre engine, and initial entry; latest Vite workflow run 114 passed.
- [x] UI/PWA structural checks, English/Spanish wiring, role route guards, offline artifacts, and classic UI fallback checks pass.

## Release blockers — must close before public launch or live charges

- [ ] **Historical credential remediation:** Gitleaks still finds the historical `backend/.env` credential in reachable Git history. Keep the finding visible. After successful real push verification and confirmation that all affected credentials are rotated, rewrite only the PR development branch histories (PR #1 and stacked PR #2), then rerun full-history scans. Do not rewrite `main`.
- [ ] **Real push delivery:** restore the existing Emergent beta runtime (currently paused/credits exhausted), create a real authenticated beta browser subscription, send a push using the rotated VAPID pair, and verify receipt. Configuration presence or mocked tests do not count.
- [ ] **Provider sandbox E2E:** execute complete Stripe Checkout and webhook delivery with a sandbox buyer, and PayPal sandbox approval/capture. Verify provider-side transaction records and application-side subscription/entitlement state, including retries, duplicate events, cancellation/refund paths where applicable.
- [ ] **Live visual/functional validation:** test actual beta runtime on desktop and mobile, role by role (crew, contractor, admin, super-admin), English and Spanish, modern UI and Classic fallback, job creation/acceptance/completion, messaging, maps, and PWA install/offline behavior.
- [ ] **Production configuration review:** confirm production-only secrets and webhook endpoints are set in the production secret manager, verify HTTPS/canonical origins, payment mode is explicitly live only at launch, webhook signing secrets match provider dashboards, backups and restore procedure work, and monitoring/alerts are active. Never put secret values in Git or issue logs.
- [ ] **Legal/business launch readiness:** verify current Terms, Privacy Policy, contractor/customer disclosures, cancellation/refund rules, platform fees, tax/accounting treatment, and any required business/payment-provider approvals for the actual operating model.
- [ ] **Final release regression:** rerun all CI/security scans after history remediation and after production configuration changes; verify no new dependency advisories or secret findings; retain test accounts until all final validations are complete.

## Controlled launch sequence

1. Complete beta runtime restoration and actual push receipt.
2. Confirm credential rotation; securely rewrite PR #1 and stacked PR #2 history without touching `main`; rerun full-history secret scan.
3. Complete Stripe and PayPal sandbox E2E and entitlement reconciliation.
4. Complete role-by-role mobile/desktop visual and workflow validation.
5. Complete production configuration, backup/restore, monitoring, legal, and provider readiness checks.
6. Obtain explicit release approval; merge/deploy only with that approval.
7. Run small controlled live transaction and refund/settlement reconciliation before broad user onboarding.
8. Keep beta test accounts until final production validations are signed off; remove them afterward.

## Important limitations

Automated tests using fake providers are not proof of real payment acceptance. A successful frontend build is not proof of a production deployment. This checklist does not authorize merging, deploying, changing production traffic, or modifying real customer/payment records.
