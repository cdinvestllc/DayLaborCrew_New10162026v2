# DayLaborCrew Payment Provider and Wallet Architecture

Status: product direction documented; provider underwriting, implementation, sandbox testing, and release approval remain required.

## Required payment providers

DayLaborCrew must support all three providers:
1. Stripe
2. PayPal
3. Square

These are complementary payment options, not mutually exclusive alternatives. Each provider must be independently configurable and independently enabled/disabled by an authorized administrator.

## Provider availability controls

The administrator payment settings must provide, for each of Stripe, PayPal, and Square:
- An independent enable/disable control for new wallet top-ups.
- A default-provider selector that can select only an enabled, configured, live-approved provider.
- Separate configuration/connection status, sandbox verification status, live approval status, webhook health, and last reconciliation status.
- An audit record for every availability/default change, including administrator, previous/new state, timestamp, and reason.

Disabling a provider:
- Removes it from the user-facing list of available methods for new top-ups.
- Blocks creation of new checkout sessions/payment intents through that provider.
- Does not delete, rotate, overwrite, or otherwise change API credentials, API configuration, webhook secrets, or provider account settings.
- Does not disable webhook endpoints, status lookup, refunds, chargeback handling, or reconciliation for transactions already created through that provider.
- Does not erase provider transaction history or affect internal wallet balances.
- Does not cancel pending transactions automatically; they must complete, fail, or expire according to provider status and documented handling.

If the default provider is disabled, select another enabled and live-approved provider. If none are eligible, clearly explain that top-ups are temporarily unavailable while keeping the rest of the application and wallet history usable.

## User payment screen and API

The payment screen must obtain available methods from a server-side payment-methods endpoint. It must not hardcode provider availability. The backend must re-check provider status when creating each payment; frontend visibility is not authorization. Only enabled, configured, environment-appropriate, approved providers are shown. The transaction history must continue identifying the provider used even if that provider is later disabled.

## Provider-neutral wallet

The DayLaborCrew wallet and ledger are internal and provider-neutral. Stripe, PayPal, and Square integrations collect payment for top-ups; marketplace fees debit the internal ledger. Provider integrations must not own or independently calculate the wallet balance.

Wallet scope for this product:
- Non-transferable internal credits usable only for DayLaborCrew marketplace services such as job postings, paid lead applications, and profile/job boosts.
- No peer-to-peer transfers, cash withdrawals, wage payouts, payroll, escrow, or cash-equivalent redemption.
- Separate purchased-credit and promotional-credit balances.
- Append-only ledger entries with user, integer-cent amount, currency, transaction type, provider reference, idempotency key, timestamp, and balance impact.
- Atomic conditional debits; no negative balances or double spending.
- Refunds/reversals as compensating ledger entries, never edits/deletions of historical entries.
- Promotional credit terms, eligibility, restrictions, and expiration must be clearly disclosed.
- Credit a top-up only after server-side provider verification and/or authenticated webhook processing; never trust a browser redirect alone.
- Idempotent handling of duplicate, delayed, failed, refunded, and out-of-order provider events.

## Provider integration requirements

### Stripe
Retain the existing Stripe integration and isolate new wallet top-up behavior behind a provider adapter. Use server-side payment creation, verified webhook signatures using the exact raw request body, idempotency keys, amount/currency/owner/reference validation, and safe refund/reconciliation handling.

### PayPal
Retain the existing PayPal integration and add wallet top-up support through a provider adapter. Verify server-side order/capture status, amount, currency, owner, and internal top-up reference before crediting. Validate webhook authenticity and handle duplicate/out-of-order events idempotently.

### Square
Add Square using the Web Payments SDK for browser-side tokenization and Square Payments API on the backend. Do not collect or store raw card numbers or CVV in DayLaborCrew. Use Square sandbox for development. Use unique idempotency keys, persist pending provider transactions, verify amount/currency/status/owner/internal reference before crediting, validate webhook signatures against the exact raw request body and configured notification URL, and handle duplicate/delayed/failed/canceled/refunded events safely.

Square configuration must be stored only in deployment secrets/configuration, never source control:
- Environment (sandbox/production)
- Application ID (public client configuration)
- Location ID
- Access token (server-side secret)
- Webhook signature key (server-side secret)
- Configured webhook notification URL

Keep sandbox and production credentials separate. Square seller OAuth should not be added unless the business model changes to process payments on behalf of independent sellers and the provider has approved that structure.

## Provider approval and launch gates

Do not assume any provider has approved the proposed wallet. Before real top-ups are enabled, submit the complete business model separately to Stripe, PayPal, and Square, including $20/$50/$100 wallet purchases and discounts, paid job posts, paid applications/leads, boosts, founder credits, and gamification rewards. Obtain written confirmation and complete legal/accounting review of stored-value, prepaid-credit, consumer-protection, refund, tax, and worker-related implications. Confirm provider account activation, terms, chargeback handling, settlement/reserve requirements, and applicable restrictions.

Complete sandbox tests for successful top-up, decline, timeout, duplicate webhook, invalid signature, refund, provider disabled during pending checkout, provider failover/default selection, and reconciliation. A controlled live transaction/refund requires explicit release approval.

## Security and operational invariants

- Secrets remain in the deployment secret manager/environment, never source control or frontend bundles.
- Provider availability settings are separate from credentials and API/webhook configuration.
- Only authorized administrators may change provider availability; audit every change.
- Public APIs expose safe availability metadata only, never credentials or secret account details.
- Disabling a provider must not prevent internal processing of existing transactions or reconciliation.
- No provider is enabled for production wallet top-ups until its exact use case is approved and live-verified.
- Provider outages must not corrupt wallet balances or allow duplicate credits/debits.

## Migration and compatibility

Existing Stripe and PayPal payment/subscription routes must remain functional during wallet development. Add wallet top-ups incrementally behind the provider-neutral adapter and preserve existing payment safety tests. Square is an additional third provider, not a replacement for either existing provider. Do not remove legacy flows until wallet migration is fully tested and separately approved.
