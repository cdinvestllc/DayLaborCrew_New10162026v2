# DayLaborCrew implementation and release status report

Report date: 2026-12-26
Branch: `chatgpt/vite-migration`
Pull request: #2 (draft, open, unmerged)
Reviewed head: `fe3e6af2fd0e8a0a31c94fa28fdf4812143bc223`

## Executive status

- **Overall application implementation estimate: 75%**. This is an engineering estimate based on the implemented feature areas and remaining integration/release gates, not a measured code-completion metric.
- **Wallet + paid marketplace messaging scope: 30%**. The ledger foundation and worker application endpoint exist, but the client posting fee, provider funding, recovery guarantees, refunds, and paid-contact authorization are not complete.
- **Production release readiness: 45%**. This is lower than feature implementation because authenticated preview validation, payment-provider E2E, push delivery, secret remediation, dependency remediation, backup/restore, and final release approval remain outstanding.
- **Latest CI status: not verified**. No pull_request workflow run was returned for the reviewed head SHA. Do not interpret this as a pass or as proof that workflows are disabled.

Percentages are directional estimates. They are not substitutes for passing CI, security scans, user-journey testing, or production approvals.

## Wallet and payment-lock scope

| Capability | Status |
|---|---|
| Integer-cent wallet account and ledger primitives | Implemented, not production-hardened |
| Authenticated wallet balance endpoint | Implemented |
| Worker application fee ($2.50) | Endpoint implemented |
| Insufficient-balance rejection | Implemented in code; fresh CI not verified |
| Debit idempotency | Basic protection implemented; crash recovery incomplete |
| Client job-post fee ($7.50) | Not implemented |
| Wallet top-ups via Stripe / PayPal / Square | Not implemented |
| Provider settlement verification into wallet | Not integrated |
| Atomic multi-document transaction or repair worker | Not implemented; release blocker |
| Authorized refund workflow and recovery | Helper exists; authorization/integration incomplete |
| Job-specific paid messaging unlock | Not implemented |
| Direct API tests for both participants, refunds, and bypass attempts | Incomplete |
| Live provider processing | Not enabled; must remain disabled pending approval |

### Verified code observations

- `backend/utils/wallet.py` stores integer cents and has credit, debit, balance, and compensating-refund helpers.
- `backend/routes/wallet_routes.py` exposes wallet balance and a worker application endpoint charging 250 cents.
- The application route reserves a pending application and uses an idempotency key, but a process interruption can leave payment/application state pending.
- `backend/utils/profile_view.py` still bases marketplace contact access on accepted shared jobs and legacy `contact_unlocks`; it does not yet enforce the required paired wallet-paid job-post/application relationship.
- `backend/routes/job_routes.py` still consumes the legacy job-post credit. The $7.50 wallet fee is not wired into authenticated job creation.
- The existing wallet foundation document explicitly defers provider top-ups, client job-post charging, messaging unlock, and transaction/recovery hardening.

## Broader application status

The repository contains substantial implemented work across authentication/security, privacy controls, job lifecycle, role-based dashboards, messaging, admin messaging, display names, AI support foundation, PWA identity, UI refresh, Vite migration, and performance splitting.

The 75% overall estimate accounts for these existing implementation areas while reserving completion credit for integration, tests, security remediation, preview validation, and release operations. It must not be read as 75% production-ready.

## Remaining work, in dependency order

1. **Wallet consistency and crash recovery**
   - Use supported MongoDB replica-set transactions for ledger/account/application/job writes, or implement a durable, idempotent reconciliation worker with explicit recovery states.
   - Ensure retry behavior can safely finish or compensate interrupted credits, debits, refunds, and application reservations.
   - Add concurrency and fault-injection tests.

2. **Client job posting**
   - Implement the $7.50 wallet debit for authenticated contractor/client job posts.
   - Validate active Service Catalog categories and preserve one-time task, short shift, temporary crew assistance, guest posting, and existing job fields.
   - Make job creation and payment outcome safely retryable; preserve legacy subscription routes only as an explicit compatibility path until migration is approved.

3. **Job-specific paid messaging unlock**
   - Require the relevant job to have a successful $7.50 client post debit and the worker to have a successful $2.50 application debit.
   - Bind the unlock to the exact contractor, worker, and job; do not grant broad pair access from an unrelated paid job.
   - Enforce the same rule on conversation creation, inbox listing, thread reads, and replies.
   - Keep admin/support messaging exempt. Define refund/cancellation effects on access.

4. **Provider funding and reconciliation**
   - Implement Stripe, PayPal, and Square wallet top-up adapters with signed/authenticated webhook verification, idempotency, amount/currency/owner checks, duplicate and delayed event handling, and reconciliation.
   - Obtain written provider approval for the wallet model and packages before live enablement.

5. **Automated verification**
   - Add tests for both roles, insufficient balance, duplicate requests/webhooks, concurrency, crash recovery, refunds, revoked access, and direct API bypass attempts.
   - Trigger and inspect CI on the final commit; run the full backend/frontend/security validation suite.

6. **Other release gates**
   - Complete authenticated role-by-role browser testing in Emergent preview.
   - Verify Stripe test mode, PayPal sandbox, push delivery, email, PWA/offline behavior, admin controls, privacy, monitoring, and operational alerts.
   - Resolve frontend dependency advisories and finish backend dependency review.
   - After credential rotation and verified push delivery, follow the approved scoped Git-history remediation plan; do not rewrite `main`.
   - Complete disposable-environment backup/restore and rollback drills.
   - Confirm production configuration, domain/TLS, CORS, provider approvals, and explicit release authorization.

## Release safeguards

- PR #2 is draft/open and targets PR #1's development branch; it is not merged.
- PR #1 remains draft/open against `main`; `main` is unchanged by this work.
- No deployment, DNS change, live payment, production data change, or Git-history rewrite was performed.
- Keep beta test accounts until final production validations pass.
- Do not enable real wallet money movement until transaction/recovery, provider approvals, reconciliation, refund controls, and E2E tests pass.

## Bottom line

The application is substantially built, but **it is not ready for public release**. The wallet/payment-lock feature is still an integration project, not a finished paid marketplace workflow. The highest-priority blockers are ledger crash safety, the $7.50 client posting charge, provider top-ups, job-specific messaging authorization, and end-to-end tests.
