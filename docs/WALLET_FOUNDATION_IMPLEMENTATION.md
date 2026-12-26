# Wallet foundation and worker application

- Integer-cent wallet accounts; append-oriented ledger records for credits, debits and refunds.
- Server-side worker application endpoint: POST /api/wallet/applications/{job_id}; charges 250 cents and requires an Idempotency-Key header.
- Only active crew accounts may apply; job must be open; insufficient balance returns HTTP 402.
- Client APIs cannot set or credit balances. Provider settlement must be verified server-side before trusted credit_wallet() is called.
- Each application stores its wallet debit ledger reference for audit.
- This increment does not yet convert contractor job posting to the $7.50 wallet fee, integrate provider top-ups, or connect application records to conversation authorization.
- Multi-document crash recovery and refund authorization require a replica-set transaction/repair-worker hardening pass before enabling real money movement. No live balances or payment providers are touched by this change.
