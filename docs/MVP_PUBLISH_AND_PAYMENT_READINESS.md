# MVP Publish and Payment Readiness

Last reviewed: 2026-12-25 (GitHub Actions run 51857053414)
Repository: `cdinvestllc/DayLaborCrew_New10162026v2`
Release scope: limited MVP beta-to-public launch; not the full v1 roadmap.

## Release decision

**Do not publish to the public or enable live money collection yet.** The code has substantial automated security, dependency, payment-safety, and frontend validation. The latest CI run passed backend syntax, Python dependency audit, isolated tests, frontend audits, and Vite build; full-history Gitleaks remains failed on the historical finding. Live runtime and provider acceptance have not been verified.

## Verified complete

- [x] Vite production build and committed frontend lockfile validation.
- [x] Frontend production-only and full dependency audits passed in the latest MVP validation run; both reported 0 vulnerabilities. Vite production build also passed.
- [x] Python dependency vulnerability audit passed in the latest MVP validation run.
- [x] Backend Python syntax check passed in the latest MVP validation run.
- [x] Isolated backend/payment regression suite: 33 passed, 1 warning in the latest MVP validation run (2026-12-25). This run used isolated CI fixtures and does not prove live provider acceptance.
- [x] Role/privacy regression tests added for crew search/detail, profile masking, job ownership, staff guard, and stale/inactive tokens.
- [x] Payment safety logic and isolated tests cover Stripe signature handling, duplicate/retry behavior, PayPal ownership/amount/currency/reference checks, and idempotent fulfillment.
- [x] Frontend routes, AdminDashboard features, and map dependencies are split into lazy-loaded chunks.
- [x] Vite CI bundle budgets added for AdminDashboard shell, MapLibre engine, and initial entry; latest Vite workflow run 114 passed.
- [x] UI/PWA structural checks, English/Spanish wiring, role route guards, offline artifacts, and classic UI fallback checks pass.

## Release blockers — must close before public launch or live charges

- [ ] **Historical credential remediation:** the latest full-history Gitleaks scan (216 commits) reports one `generic-api-key` finding in historical `backend/.env`, line 13, commit `d4380adece23170ff3ed7cea82e8889ab9de35d7`. Keep the finding visible; do not add an allowlist or suppress it. After successful real push verification and confirmation that all affected credentials are rotated, rewrite only the PR development branch histories (PR #1 and stacked PR #2), then rerun full-history scans. Do not rewrite `main`.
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

## Latest automated validation snapshot (2026-12-25)\n\n- MVP validation run `51857053414`: backend syntax **passed**; Python dependency audit **passed**; isolated backend/payment tests **33 passed, 1 warning**; frontend production and full npm audits **0 vulnerabilities**, Vite build **passed**; full-history Gitleaks **failed** on the single historical finding above.\n- Vite migration validation run `51857053321`: **passed**.\n- GitHub Actions emitted a non-fatal checkout cleanup warning because the repository contains a `DayLaborCrew_FourthDraft` gitlink but no `.gitmodules` mapping. The workflow jobs themselves completed successfully apart from the Gitleaks finding. This repository metadata should be reconciled before relying on clean checkout logs.\n\n## Important limitations

Automated tests using fake providers are not proof of real payment acceptance. A successful frontend build is not proof of a production deployment. This checklist does not authorize merging, deploying, changing production traffic, or modifying real customer/payment records.
