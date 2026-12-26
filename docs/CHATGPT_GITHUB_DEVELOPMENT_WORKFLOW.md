# ChatGPT + GitHub Development Workflow

## Source of truth

GitHub is the authoritative source for application code, configuration, tests, documentation, review history, and release artifacts. ChatGPT is the primary development assistant: inspect repository files, plan changes, implement focused commits, review diffs, run available checks, and monitor GitHub Actions.

Emergent is **preview-only**. Do not use its agent for implementation, refactoring, debugging, dependency updates, security work, test generation, or documentation. Do not ask it to make source changes. Use the existing Emergent environment only to view and manually validate a preview when it is available.

## Normal development cycle

1. Read the relevant code and tests from the current GitHub branch before editing.
2. Make the smallest safe change that solves the task; preserve existing behavior, role checks, privacy boundaries, and English/Spanish support.
3. Commit directly to the appropriate existing development branch, not `main`.
4. Let GitHub Actions run the committed tests, audits, build, and security checks. Inspect failed job logs and fix the cause; never hide or suppress a real finding.
5. Review the changed files and CI results. Report exact branch, commit, test results, and unresolved blockers.
6. When a visual or end-to-end check needs a running app, use the existing Emergent preview as a read-only validation surface. Record the build/commit being previewed and any differences from GitHub. Do not edit code in Emergent.
7. Keep changes in the existing draft PR flow until release gates and explicit approval are complete.

## Branch and release protections

- PR #1: `chatgpt/crew-management-development` → `main`.
- PR #2: `chatgpt/vite-migration` → `chatgpt/crew-management-development`.
- Keep both PRs open, draft, and unmerged unless the user explicitly authorizes a change.
- Do not commit to or rewrite `main`; do not merge, deploy, change production traffic, or alter real user/payment data without explicit approval.
- Do not rewrite exposed-secret history until the replacement credentials are confirmed and real push delivery has been verified. Then remediate only the authorized development branches and rerun a full-history scan.
- Keep beta test accounts until final production validations are signed off.
- Never commit secrets, real customer data, or production uploads. Never use `npm audit fix --force`, and never suppress Gitleaks findings.
- Use isolated fixtures and fake providers for CI. A mocked test is not evidence of a real Stripe, PayPal, push, or production transaction.

## Preview-only Emergent usage

- No agent build requests or implementation tasks.
- No new Emergent jobs.
- Open the existing preview only when a visual or browser-based validation is useful.
- If the preview is unavailable, continue code development and automated validation in GitHub; mark live visual/E2E validation as blocked rather than spending credits on agent work.
- Any preview feedback becomes a concrete issue/change request implemented through ChatGPT and committed to GitHub.

## Reporting

For each development operation, report:
- what changed and the exact commit/branch;
- GitHub Actions checks and test counts that actually ran;
- preview validation status, if applicable;
- remaining blockers and whether they require user action;
- engineering completion estimate separately from public-launch and live-payment readiness.

This workflow does not itself authorize release, deployment, history rewriting, or live-money collection.

## Platform-wide autonomous AI requirement

All new product work and refactors must follow `docs/AUTONOMOUS_AI_OPERATIONS_STANDARD.md`. Design routine workflows for autonomous AI/software completion, with deterministic backend enforcement for permissions, payments, and authoritative state. Human review is an exception path for user-requested appeals, genuinely ambiguous/high-impact outcomes, and urgent safety, security, legal, or financial issues. Routine support is in-app AI-first; do not add a public support phone number or phone-support workflow. Every feature proposal and PR must document autonomy boundaries, uncertainty/failure handling, user notice/appeal, privacy, auditability, tests, and rollback. This is a design requirement, not a claim that all automation is already implemented or approved for production.
