# DayLaborCrew Autonomous AI Operations Standard

Status: mandatory platform-wide product and engineering requirement. This standard governs new features and future refactors. It does not authorize production activation before security, privacy, legal, and operational release gates pass.

## Operating principle

DayLaborCrew is an AI-first, automation-led marketplace. Routine customer and platform operations should be completed autonomously by AI and deterministic software workflows wherever safe and reliable. Human staff are an exception path for user-requested appeals, genuinely ambiguous/high-impact cases, legally required review, and urgent safety, security, or financial escalations.

The goal is to scale service without building a large phone-support or manual-operations department. Do not create routine workflows that require staff to read every application, answer every common question, approve every ordinary action, or manually process predictable lifecycle events.

## Platform-wide scope

Apply this standard to all relevant roles and journeys: workers/subcontractors, contractors, homeowners/clients, property managers, guests, and administrators.

| Domain | Autonomous default |
|---|---|
| Onboarding and profiles | Guided setup, completeness checks, validation, reminders, duplicate/consistency checks |
| Verification and trust | Eligibility detection, invitations, evidence analysis, provider checks, decisions, expiry and rechecks |
| Customer support | In-app AI answers, contextual help, troubleshooting, status explanations, case creation and follow-up |
| Job lifecycle | Form guidance, category/service-catalog validation, completeness checks, moderation/risk triage, status notifications and expiry |
| Matching and discovery | Matching suggestions, relevance explanations, availability notifications and safe ranking operations |
| Applications and messaging | Workflow prompts, policy guidance, spam/abuse detection, delivery/status updates and user-controlled communication |
| Wallet and payments | Explain balances/fees, reconcile verified provider events, issue idempotent ledger updates, detect exceptions and notify users |
| Refunds and disputes | Apply published deterministic rules where authorized; gather evidence, track cases, explain status and escalate exceptions |
| Trust and safety | Detect signals, preserve evidence, apply approved temporary safeguards, notify affected users and route urgent cases |
| Account operations | Password/account recovery guidance, security alerts, privacy request intake, data export/deletion workflows and audit logging |
| Notifications | Event-driven, preference-aware in-app/email/push notifications with deduplication and delivery tracking |
| Admin operations | AI summaries, queue prioritization, anomaly detection, policy-grounded recommendations and auditable action proposals |

This table defines target capabilities, not a claim that every capability is already implemented.

## Autonomy levels and action boundaries

1. **Informational:** AI answers from approved, current product policies and the user's authorized account context.
2. **Routine reversible actions:** AI may execute approved actions through permission-checked tools (for example, profile guidance, notification preferences, support case creation, or retrying a safe operation).
3. **Financial and consequential actions:** use deterministic backend rules, provider verification, idempotency, limits, and audit trails. AI may explain or initiate an authorized workflow but must never invent a payment result, bypass a rule, create unverified wallet credits, or independently override payment-provider evidence.
4. **High-impact decisions:** automate only where objective evidence, validated thresholds, notice, explanation, monitoring, and a meaningful appeal path exist. Otherwise return "unable to verify/decide" and provide a user-requested review path.
5. **Human escalation:** reserve staff review for user-requested appeals, ambiguous high-impact outcomes, credible urgent safety/security concerns, payment/legal/privacy disputes, and failures that automation cannot safely resolve.

Never let an AI model directly execute arbitrary database queries, access secrets, bypass role/tenant authorization, or perform unbounded administrative actions. All tools must enforce server-side authorization and least privilege.

## AI support and no-phone policy

- In-app AI chat is the primary support channel for all routine help, questions, account navigation, job workflows, verification, wallet explanations, and troubleshooting.
- No public customer-support phone number and no phone-based support channel.
- Offer written support/case tracking when AI cannot resolve a request. A human appeal is available when a user asks for review of a verification or other eligible consequential decision.
- A phone number collected for account verification or security is private account data, not a support contact channel. Never expose it in public profiles, job posts, search results, messages, logs, or AI answers to other users.
- AI must state when it is uncertain, distinguish policy from suggestions, and never claim an action succeeded until the backend confirms it.
- AI answers must be grounded in versioned product policies and current account/payment/job state. When the source is missing or conflicting, explain the limitation and create a tracked case rather than guessing.

## Trustworthy autonomous decisions

- Use evidence relevant to the specific decision; do not infer protected traits or use unrelated personal characteristics.
- Do not treat missing or inconclusive evidence as proof of fraud or misconduct.
- Give understandable reasons, next steps, and appeal mechanisms for denials, restrictions, or other material adverse decisions.
- Maintain accessible alternatives for users unable to complete a particular verification modality.
- Validate model and rule performance before launch; monitor false positives/negatives, drift, disparate outcomes, abuse, and user complaints.
- Keep model/rule versions, evidence references, decision reasons, timestamps, provider results, actions, and appeal outcomes in privacy-conscious audit records.
- Minimize collected data, restrict access, encrypt sensitive information, define retention/deletion schedules, and review third-party processors and biometric handling before use.

## Reliability and engineering requirements

Every autonomous workflow must have:
- Explicit state transitions and a deterministic source of truth.
- Server-side authorization and input validation.
- Idempotency, retry limits, duplicate-event protection, and safe handling of delayed/out-of-order events where applicable.
- Timeouts, failure states, observability, alerts, and a dead-letter/manual exception queue where appropriate.
- User notifications that reflect confirmed state, with preferences, localization, and deduplication.
- Audit logs for consequential actions without logging secrets or unnecessary sensitive content.
- A feature flag/kill switch and a safe fallback that does not corrupt user data or block unrelated app functions.
- Unit, integration, security, abuse, accessibility, and end-to-end tests; use sandbox providers and synthetic fixtures in CI.

AI should orchestrate and explain; deterministic services should enforce permissions, money movement, policy invariants, and authoritative state changes.

## Human exception handling

Human involvement is not the routine operating model, but it must remain available where needed. Build a small, queue-based exception process rather than a phone support desk. Each case should include the user's request, relevant consented evidence, prior automated steps, decision reasons, timestamps, urgency, and an auditable resolution. Staff should not need broad access to unrelated user data.

Urgent safety/security events and legally required notices must have clear written escalation paths and response targets. Do not remove these safeguards in pursuit of automation.

## Release gates

Before enabling an autonomous feature in production:
1. Define the decision/action, authority, evidence sources, risk tier, and user impact.
2. Complete privacy, security, legal, accessibility, and vendor review appropriate to the data and use case.
3. Test correct outcomes, ambiguous inputs, adversarial manipulation, prompt injection, account isolation, unauthorized tool use, failure/retry behavior, and appeals.
4. Measure accuracy and harmful error rates using representative, appropriately consented test data.
5. Verify auditability, monitoring, alerts, rollback, feature flags, and support-case fallback.
6. Confirm user-facing disclosures, explanations, preferences, and notification behavior.
7. Keep production disabled until the release gates pass and required approval is recorded.

## Product and architecture rule

New feature proposals, PRs, and refactors must state:
- What can be completed autonomously?
- Which deterministic service or approved AI capability performs it?
- What data and permissions are required?
- What happens when the system is uncertain, unavailable, or wrong?
- What user notice, appeal, or written escalation exists?
- How are safety, privacy, auditability, and rollback handled?

A manual workflow may be retained only when there is a documented legal, safety, reliability, or user-choice reason. Do not add a routine human approval step merely because it is operationally convenient.
