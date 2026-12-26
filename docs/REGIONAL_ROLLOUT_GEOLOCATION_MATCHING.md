# Geographic Rollout, Regional Landing Pages & Proximity Matching

Status: implementation specification; no production behavior is enabled by this document.

## Product rollout
- Launch market: Metro Atlanta, Georgia. Keep the initial market bounded by an administrator-managed region record rather than hard-coding a city-wide assumption.
- Expand by region in controlled stages. A region has a stable slug, display name, country, state, timezone, activation state, launch dates, supported ZIP/postal codes, optional boundary geometry, landing-page content, and feature flags.
- ZIP/postal codes are onboarding and coarse targeting hints, not geographic polygons. Use validated ZIP-to-centroid/boundary reference data and a versioned source; do not infer a user's exact position from a ZIP.
- Resolve region in this order: explicit user-selected service area; validated profile ZIP; consented device location intersected with active region boundaries; otherwise neutral/default landing page. Never block browsing or account creation solely because geolocation is denied or unavailable.
- Region-specific public pages must be server-configured and administrator-controlled (draft, scheduled, active, paused, retired). Admin changes are audited and require authorized admin roles. Pausing a page falls back to the neutral landing page, not a broken route.
- Keep page content data-driven and sanitized. Region pages must not duplicate authentication, payment, or job workflows.

## Location data and privacy
- Ask for foreground location only when the feature needs it; explain the purpose and provide a manual ZIP/service-area alternative.
- Background location is optional, separately consented, revocable, and must be supported by platform/browser permissions. Never silently track users or collect location while permission is denied.
- Store user-selected service area/ZIP separately from device coordinates. Store precise coordinates only for an explicit feature purpose, with access controls, retention limits, and deletion handling.
- Use MongoDB GeoJSON [longitude, latitude] with a 2dsphere index for proximity queries. Validate coordinate ranges, accuracy, timestamp, and source. Do not trust client-supplied region IDs or distance calculations.
- For public maps, WebSockets, and notifications, expose coarse location or distance bands only. Exact job-site coordinates are disclosed only to authorized parties under existing job acceptance/ownership rules.
- Never log raw coordinates, full address, or location history. Audit privileged location access. Define retention/deletion policies before enabling background tracking.

## Nearby opportunity notifications
- Subscribe only users who opt in to a clearly described notification category and grant the relevant OS/browser permission.
- Prefer server-side geospatial event matching against active jobs and hiring requests, using a configurable radius per region and role. A device-side geofence may supplement this where supported; it is not the source of authorization.
- Trigger on meaningful entry/dwell or a newly posted eligible opportunity, not repeated GPS pings. Deduplicate by user + opportunity + event window; enforce cooldowns, quiet hours, per-user caps, and regional feature flags.
- Send minimal notification payloads (opportunity type, broad area, deep link). Fetch protected details only after authentication and authorization. Do not include exact addresses, phone numbers, or private profile data in push payloads.
- Handle permission revocation, expired subscriptions, delivery failures, stale location, and user opt-out gracefully. Provide notification preferences and a clear off switch.
- Do not promise background proximity alerts on browsers/platforms that do not reliably support them; offer opt-in push alerts for new nearby opportunities as the cross-platform baseline.

## AI-assisted matching
- AI ranks eligible opportunities using explicit, job-relevant inputs: trade/skills, availability, distance band, pay/rate, schedule, required credentials, and user preferences.
- Apply hard eligibility and authorization filters before ranking. AI cannot override role, verification, subscription, job status, location privacy, or legal/work eligibility rules.
- Use explainable match reasons (skill fit, schedule fit, distance, pay preference); show users why an opportunity was recommended and let them tune preferences.
- Do not use protected traits or sensitive proxies. Do not infer reliability, identity, immigration status, health, or other sensitive attributes. Do not make automated hiring decisions; present recommendations for human choice.
- Start with deterministic scoring and offline evaluation. Add an LLM only for optional natural-language preference interpretation or explanations; never send unnecessary precise location or personal data to a model.
- Measure acceptance, completion, cancellation, response time, and disparate outcomes by region and role. Monitor drift and allow users/admins to report bad matches.

## Admin controls and rollout gates
- Region CRUD, activation/scheduling, ZIP coverage, page content, notification radius/cooldowns, and feature flags are admin-only and audit logged.
- Feature flags are independent: regional landing pages, ZIP/service-area resolution, proximity notifications, AI ranking. Default all new capabilities off except the explicitly launched Atlanta landing page after content and QA approval.
- Add a region in shadow mode first; validate boundary/ZIP resolution and match counts without sending notifications. Then enable public page, then opt-in alerts, then AI ranking.
- Include emergency kill switches for each capability and a global location-notifications kill switch.
- Require staging tests for location permission denial, spoofed coordinates, boundary edges, ZIP ambiguity, duplicate notifications, stale subscriptions, quiet hours, opt-out, role authorization, and exact-address leakage.
- Roll out by small cohorts and region; compare reliability and safety metrics before expansion. Keep a neutral fallback landing page and Classic UI fallback.

## Suggested implementation sequence
1. Region configuration model, admin authorization/audit, public active-region resolver, neutral fallback.
2. ZIP/service-area selection and region-specific landing page rendering; seed Metro Atlanta as an inactive/draft region until approved.
3. Geospatial indexes and privacy-safe nearby opportunity query; tests for authorization and location redaction.
4. Opt-in notification preferences, subscription lifecycle, deduplication, cooldowns, quiet hours, and kill switches.
5. Deterministic explainable matching baseline with offline evaluation; AI explanation layer only after privacy review.
6. Admin dashboards, metrics, staged activation, and role-by-role browser validation.

## Acceptance criteria
- Users can browse/register without location permission and can manually choose a ZIP/service area.
- Only active regional pages are served; paused/unknown regions fall back safely.
- Admin-only region controls are enforced server-side and audited.
- Proximity notifications require explicit opt-in, are deduplicated/rate-limited, contain no private location data, and stop immediately after opt-out.
- Search and notification results respect existing job visibility, crew acceptance, and profile privacy rules.
- AI recommendations are explainable, job-related, non-discriminatory, and never autonomously hire or reject a person.
- English/Spanish content, responsive layouts, accessibility, and existing auth/payment/job workflows remain intact.