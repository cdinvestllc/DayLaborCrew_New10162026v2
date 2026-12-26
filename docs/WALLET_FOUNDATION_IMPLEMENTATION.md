# Wallet foundation and paid marketplace workflow

## Implemented in the development branch

- Wallet accounts and ledger entries use integer cents.
- Wallet credits, debits, and compensating refunds execute in MongoDB transactions through the Motor client's `with_transaction`; the wallet fails closed if transaction support is unavailable.
- Authenticated wallet balance endpoint: `GET /api/wallet/balance`.
- Worker application endpoint: `POST /api/wallet/applications/{job_id}`; charges 250 cents and requires `Idempotency-Key`.
- Worker dashboard submits a $2.50 application without auto-accepting the job. The client receives an idempotent notification and can open a conversation with the applicant. The separate job-accept endpoint rejects calls without a submitted paid application.
- Authenticated client job posting charges 750 cents. The active service-catalog category is validated before charging, and the dashboard discloses the fee before submission.
- Client job posts reserve a durable idempotency record and deterministic job ID. Retrying with the same request key reuses the same debit and completes publication instead of charging again.
- Every wallet-paid job records its post debit ledger ID. Every paid worker application records its debit ledger ID.
- Marketplace conversations require both payment records for the exact same job and participant pair. The Messages page lists only eligible paid job connections and requires selection of the job.
- A staff-only refund endpoint writes a compensating wallet refund and audit record. Refunding the worker application or client job-post debit revokes the corresponding messaging unlock.
- Focused unit tests cover successful and insufficient-balance debits, duplicate debit idempotency, refund idempotency, and paired messaging access/refund revocation.

## Still required before production

- Confirm the deployed MongoDB topology supports replica-set transactions. Standalone MongoDB will fail closed; do not disable transaction enforcement.
- Run full authenticated API, multi-process concurrency, fault-injection, duplicate-request, and crash/retry tests in the isolated beta environment.
- Add operational reconciliation and alerting for stale application and job-post request records, plus an administrator review queue for refunds.
- Integrate Stripe, PayPal, and Square wallet top-ups only after each provider has approved the described stored-value/marketplace model in writing. Each adapter must verify settlement, amount, currency, owner, metadata/reference, signature, duplicates, refunds, and delayed events before calling trusted `credit_wallet()`.
- Implement provider-specific webhook reconciliation and refund synchronization. Do not credit wallet balance from a browser redirect or unverified client payload.
- Obtain legal/accounting review for wallet balances, package discounts, promotional credits, refunds, and marketplace fees.
- Keep real money movement disabled until provider approval, sandbox end-to-end tests, reconciliation, and release authorization are complete.

## Explicit limitations

- Guest job posting remains on its existing separate checkout flow; it does not create a user wallet or worker marketplace conversation.
- Existing Stripe/PayPal subscription and legacy contact-unlock products remain separate. They do not satisfy the paired $7.50 client post + $2.50 worker application rule for a wallet job conversation.
- The $7.50 wallet fee is applied to authenticated contractor job posts. Emergency surcharge rules and wallet funding packages are not yet integrated.
- No production balances, live provider credentials, DNS, deployments, or user payment records were modified.
