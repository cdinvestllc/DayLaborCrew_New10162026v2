# DayLaborCrew Verified Badge Standard

Status: development policy and workflow. Do not enable paid badge sales in production until identity-verification tooling, refunds, provider testing, legal review, and operational staffing are approved.

## What the badge means

The DayLaborCrew Verified Badge means DayLaborCrew has reviewed the account holder's identity evidence, control of contact channels, and profile/work information against the published qualification checklist.

It does **not** mean:
- The person passed a criminal, civil, driving, or other background check.
- DayLaborCrew guarantees workmanship, safety, honesty, licensing, insurance, or job outcomes.
- The person is licensed or insured unless those credentials are separately checked and displayed with their own status.

A background check is a separate, optional screening product with its own consent, provider, disclosures, and status label. Never use "background checked" as a synonym for "Verified Badge."

## Qualification checklist

An applicant must satisfy all of the following before an administrator approves the badge:

1. **Identity evidence:** legal name is matched to a valid government-issued identity document and a live selfie/liveness check through an approved identity-verification provider. Prefer provider-hosted verification; do not store raw ID images or biometric templates in DayLaborCrew.
2. **Account control:** email is verified; phone number is verified by one-time code; the applicant controls the account and has no unresolved account-takeover concern.
3. **Profile quality:** real profile photo, consistent display/legal name, primary service category, skills, service area, availability, and a useful description.
4. **Work evidence:** at least one portfolio/work sample, or an approved alternative for new workers (for example, a reference or practical skill demonstration). Do not fabricate or imply completed jobs.
5. **Business claims:** if the applicant claims a company, license, insurance, certification, or trade credential, verify the specific claim separately before showing it as verified.
6. **Trust and conduct:** accept the marketplace terms and worker code of conduct; review available platform history and unresolved serious complaints, fraud flags, or safety reports. Ratings alone should not automatically disqualify a new worker.
7. **Human approval:** trained staff review the evidence and record a decision, reviewer, timestamp, and concise reason. Payment alone must never activate a badge.

Until an approved identity provider is integrated, the current manual-review workflow must be treated as an interim profile/account review only. Do not describe it publicly as completed identity verification. Keep paid sales disabled or label the feature as a pending application until the full identity step is available.

## Maintaining status

- Initial badge term: 12 months from approval.
- Re-verify email and phone at renewal; repeat identity/liveness verification when the provider or risk policy requires it, and whenever a material account identity change occurs.
- Keep the profile current: photo, trade, service area, skills, and contact details.
- Monitor substantiated fraud, impersonation, serious safety, harassment, and repeated policy violations. Provide notice and an appeal path before revocation when safe and legally appropriate.
- Allow staff to suspend or revoke a badge immediately for credible urgent safety or fraud concerns, with an audit trail and later review.
- Expire the badge automatically at the end of its term unless renewed and re-approved.
- Show the public badge only while active. Display a separate, explicit background-check label only when a distinct screening is actually completed and current.

## Recommended pricing and refunds

- Workers / subcontractors: **$19.99 per year** introductory price.
- Contractors / businesses: retain the existing **$39.99 per year** proposal until pilot data supports a change.
- Charge for the application/review process, not for guaranteed approval or placement.
- Disclose the fee, annual term, renewal date, review criteria, expected review window, and refund policy before checkout.
- If an application is declined, refund the badge fee in full. The current development workflow flags refunds as required for staff to process through the payment provider; automated refunds are not yet implemented.
- Do not silently auto-renew. Require clear opt-in and advance notice until the renewal and cancellation flow is fully tested.
- Do not sell higher trust levels or let higher payment tiers bypass the qualification checklist.

## Public wording

Use: "DayLaborCrew Verified — identity and profile review completed."

Always make the explanation accessible: "This badge confirms DayLaborCrew reviewed the account holder's identity and profile information. It is not a background check and is not a guarantee of work quality or safety."

Do not use the badge as a paid ranking boost. Keep ranking, reviews, licensing/insurance claims, and background screening distinct.

## Release gates

Before production badge sales:
- Integrate and test an approved identity and liveness verification provider.
- Verify email and phone using explicit verified states, not merely the presence of contact details.
- Complete staff review training, escalation, appeal, and refund procedures.
- Implement automated or auditable refund processing for declined applications.
- Obtain legal/privacy review for identity data, biometric processing, retention, worker screening, advertising claims, and renewal disclosures.
- Test payment success, duplicate/late webhook, refund, rejection, revocation, expiry, renewal, and public badge visibility.
- Keep badge sales disabled until payment provider approval and end-to-end tests are complete.

## Development release switches

The backend defaults both switches to false:
- `VERIFIED_BADGE_SALES_ENABLED=false` blocks new paid badge checkout sessions.
- `VERIFIED_BADGE_IDENTITY_REVIEW_ENABLED=false` blocks admin approval from activating badges.

Do not enable either switch until the identity provider and liveness flow, staff checklist, provider-approved payment/refund flow, and operational controls described above are implemented and tested. The development UI therefore displays "Opening Soon" by default. Existing badges are not bulk changed by these switches.
