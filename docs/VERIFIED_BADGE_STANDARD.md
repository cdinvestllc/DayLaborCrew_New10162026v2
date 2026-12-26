# DayLaborCrew Verified Badge Standard

Status: product policy for development. The badge is free. Automated decisions, AI support, and appeal operations must be implemented and validated before production activation.

## What the badge means

The DayLaborCrew Verified Badge means the platform's automated verification workflow reviewed the account holder's submitted identity evidence, control of contact channels, and profile/work information against the published qualification checklist.

It does **not** mean:
- The person passed a criminal, civil, driving, or other background check.
- DayLaborCrew guarantees workmanship, safety, honesty, licensing, insurance, or job outcomes.
- The person is licensed or insured unless those credentials are separately checked and displayed with their own status.

A background check is a separate screening product with its own consent, provider, disclosures, and status label. Never use "background checked" as a synonym for "Verified Badge."

## Free, invitation-led model

- No application fee, subscription, renewal fee, or payment to obtain or retain the badge.
- The platform evaluates eligible accounts automatically and sends an in-app/email invitation when the account appears ready to apply.
- The user chooses whether to submit an application. An invitation is not an approval or guarantee.
- Offer a configurable, one-time wallet-purchase incentive after approval (recommended starting point: 10% off the first wallet purchase, capped at $5 and expiring after 14 days). This is a marketplace activation incentive, not a badge fee or a paid trust tier. Clearly disclose the terms and prevent duplicate redemption.
- Existing paid badge applications must be reviewed for fair treatment and refunded/credited under an approved transition plan; do not silently convert paid applications into a free application without resolving prior charges.

## Autonomous AI verification

The intended default is end-to-end automated review. Staff should not routinely approve applications.

1. **Evidence intake:** collect only the information necessary for the published checklist. Explain the purpose, vendor involvement, retention, and any biometric processing before consent.
2. **Automated checks:** use approved identity-verification services and AI-assisted document/image analysis to assess document validity, document-field consistency, liveness/provider results, account/contact control, profile completeness, work samples, and consistency between claims and submitted evidence.
3. **Decision:** approve automatically only when all required checks pass with sufficiently high confidence and no disqualifying risk signal exists. A verified result must be based on evidence and provider results, not an AI guess.
4. **Uncertain or failed checks:** return a denial / "unable to verify" result with a plain-language reason, the specific evidence that needs correction, and a clear appeal action. Do not label uncertainty as fraud or misconduct. The user may request review by a live agent; that appeal is the exception that enters a human queue.
5. **Auditability:** store decision status, rule/model and provider versions, evidence references (not unnecessary raw copies), timestamps, confidence/threshold outcomes, reason codes, and appeal outcome. Provide an internal audit trail and a user-accessible explanation.
6. **Rechecks:** rerun relevant automated checks on material account changes, reported compromise, expiry, or credible risk events. Notify users of suspension/expiry and provide an appeal path.

AI must not infer or use protected traits (such as race, religion, disability, or sex), attractiveness, facial emotion, or unrelated characteristics to determine eligibility. Do not use face recognition or biometric matching unless an approved provider, explicit informed consent, privacy/legal review, and applicable-law controls are in place. Prefer provider-hosted identity/liveness checks; do not store raw ID images or biometric templates in DayLaborCrew unless a documented legal/security review specifically approves it. Provide an accessible alternative when a user cannot complete a particular image or liveness step.

The AI must distinguish a failed check from missing or inconclusive evidence. "Uncertain = deny" means the badge is not granted until the user successfully appeals or supplies acceptable evidence; it must never become an unsupported accusation or an irreversible denial. Do not deny solely because a new worker lacks ratings or prior platform jobs; accept appropriate alternative work evidence such as a portfolio, reference, or skills demonstration.

## Qualification checklist

1. **Identity evidence:** legal name and valid government-issued identity evidence, checked through an approved provider; liveness only with consent and approved safeguards.
2. **Account control:** verified email and phone contact channel, plus account-security checks. A phone number is a private verification channel and must never be published or distributed.
3. **Profile quality:** real profile photo, consistent name, primary service category, skills, service area, availability, and useful description.
4. **Work evidence:** portfolio/work sample or approved alternative for new workers. Do not fabricate or imply completed jobs.
5. **Business claims:** separately verify any claimed company, license, insurance, certification, or trade credential before displaying it as verified.
6. **Trust and conduct:** terms/code-of-conduct acceptance and automated review of substantiated platform risk signals. Ratings alone should not automatically disqualify a new worker.

## AI support and contact policy

- All routine support, help questions, how-to guidance, account navigation, FAQs, and support chats are handled by the AI assistant using approved product knowledge and account-authorized tools.
- No public customer-support phone number and no phone-based support channel. Never expose a user's private verification phone number to another user or publish it in profiles, listings, or support content.
- Provide in-app AI chat and a written support/contact route for cases the AI cannot resolve.
- A user-requested live-agent review of a verification denial is supported and routed to a human appeal queue. The agent reviews the evidence and AI decision record; the appeal does not guarantee approval.
- The AI must not invent policy, payment status, refunds, account actions, or completed work. If it cannot safely resolve a request, it should explain the limitation and create a tracked support case or direct the user to the appropriate written workflow.
- Security incidents, credible threats, urgent safety reports, suspected account compromise, payment disputes, and legal/privacy requests require a tracked escalation path even though routine support remains AI-operated. Do not make a phone number the escalation mechanism.

## Maintaining status

- Initial badge term: 12 months from approval.
- Re-verify contact channels at renewal; repeat identity/liveness verification when the provider or risk policy requires it, and whenever a material identity change occurs.
- Keep profile photo, trade, service area, skills, and contact details current.
- Suspend/revoke for substantiated fraud, impersonation, serious safety issues, or material misrepresentation. Provide notice and an appeal path when safe and legally appropriate.
- Expire automatically at term end unless renewed and re-approved.
- Show the public badge only while active. Display a separate background-check label only when a distinct screening is actually completed and current.

## Public wording

Use: "DayLaborCrew Verified — identity and profile review completed."

Always make the explanation accessible: "This badge confirms DayLaborCrew reviewed the account holder's identity and profile information. It is not a background check and is not a guarantee of work quality or safety."

Do not use the badge as a paid ranking boost. Keep ranking, reviews, licensing/insurance claims, and background screening distinct.

## Release gates

Before production activation:
- Integrate an approved identity/document/liveness provider and complete privacy, biometric, accessibility, and legal review.
- Implement automated eligibility, decision explanations, confidence thresholds, audit records, notification/invitation, appeal routing, and human appeal tools.
- Validate accuracy and false-positive/false-negative rates using representative, consented test data; monitor drift and provide a rollback/disable switch.
- Ensure the model does not use protected traits or unrelated image attributes.
- Implement AI support grounded in current product policies, with permission checks, audit logs, safe escalation, and no public support phone number.
- Resolve legacy paid applications fairly and test the incentive against wallet accounting/idempotency rules.
- Test approval, denial, inconclusive evidence, appeal, revocation, expiry, renewal, notification, privacy deletion/retention, and public badge visibility.
- Keep the feature disabled until these safeguards and end-to-end tests pass.

## Development controls

The previous paid badge checkout and payment-dependent approval design is obsolete product direction. Remove paid badge checkout and fee settings; badge application and renewal must not require payment. Do not enable automated approval until the identity provider, decision controls, appeal workflow, audit trail, privacy review, and AI support controls are implemented and tested.
