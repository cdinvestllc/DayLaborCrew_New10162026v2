# DayLaborCrew Production Domain Plan

Status: proposed production hostnames; DNS and hosting bindings are NOT configured by this document.

## Canonical hostname plan

| Hostname | Audience / purpose | Application identity |
| --- | --- | --- |
| `daylaborcrew.com` | Public brand website and canonical entry point | DayLaborCrew |
| `www.daylaborcrew.com` | Optional alias/redirect to the canonical public website | DayLaborCrew |
| `pro.daylaborcrew.com` | Worker / subcontractor application (`crew` role) | DayLaborCrew Daily Laborers |
| `app.daylaborcrew.com` | Contractor, homeowner, property-manager and client application (`contractor` role) | DayLaborCrew |
| `api.daylaborcrew.com` | Shared FastAPI backend; not a user-facing app | API |

The Pro and Client experiences may initially use the same frontend build and backend deployment, but must be bound as separate hostnames with independent PWA install identities and strict audience routing. This is not a claim that separate native mobile binaries exist.

## Hosting and DNS connection sequence

1. Identify the current DNS provider for `daylaborcrew.com` and the hosting provider(s) serving the frontend and FastAPI backend.
2. Add `pro.daylaborcrew.com` and `app.daylaborcrew.com` as custom domains in the frontend hosting project. If the host supports multiple domains on one project, both may target that project; configure hostname-aware app identity and role routing.
3. Add `api.daylaborcrew.com` as a custom domain in the backend hosting project/service.
4. Copy the exact DNS targets supplied by each hosting provider. At the authoritative DNS provider, create:
   - CNAME `pro` -> exact frontend target supplied by the frontend host.
   - CNAME `app` -> exact frontend target supplied by the frontend host.
   - CNAME `api` -> exact backend target supplied by the API host.
   - Configure `www` as a host-level redirect or CNAME only after confirming how the root website is hosted.
5. Do not guess A-record IPs, CNAME targets, or change nameservers. Preserve existing root-domain, email, MX, SPF, DKIM and DMARC records.
6. Enable and verify HTTPS certificates for all three application/API hostnames before sending traffic. Do not publish HTTP-only endpoints.
7. Verify DNS, TLS, frontend deep links, API health, WebSocket upgrades, login, password reset, payment return URLs, and notification links on each hostname before production use.

DNS records cannot be made live from this repository. A DNS record only routes a hostname; the hosting provider must also accept/bind that hostname and serve the correct application. See the hosting provider's custom-domain instructions for the actual target values.

## Required application configuration before production

- Frontend canonical origins:
  - Pro: `https://pro.daylaborcrew.com`
  - Client: `https://app.daylaborcrew.com`
  - API: `https://api.daylaborcrew.com`
- Backend `CORS_ORIGINS` must explicitly allow only the two app origins (plus any separately approved admin/preview origin required during controlled testing). Never use `*` with credentials.
- WebSocket origin checks and authentication must permit only approved app origins.
- Auth callback, password-reset, email-verification, OAuth callback, payment success/cancel, and notification deep links must be generated from the correct audience origin. Validate redirect destinations server-side against an allowlist; do not accept arbitrary return URLs.
- If browser cookies are used across app/API subdomains, configure Secure, HttpOnly, an appropriate SameSite policy, CSRF protection, and the narrowest workable cookie domain only after reviewing the existing authentication implementation. Do not broaden cookie scope by assumption.
- Keep API secrets server-side. Do not place provider credentials in Vite environment variables.
- PWA manifests must be selected by hostname, not only by the authenticated user's role:
  - Pro host serves `/manifest-pro.json`, with Pro-specific `id`, `start_url`, `scope`, name and icon.
  - Client host serves `/manifest-client.json`, with Client-specific `id`, `start_url`, `scope`, name and icon.
  - Service-worker scope and cache naming must not allow one audience's app shell or private cached data to leak into the other audience.
- Enforce audience access on the backend as well as in the UI. A `crew` account must not use client-only experiences; a `contractor` account must not use Pro-only experiences. Admin access remains separately controlled.
- Keep existing shared account, job, messaging, payment and notification workflows intact while applying the audience boundary.

## DNS handoff checklist

The domain owner/operator must provide or confirm:
- DNS provider login/access (never send passwords or API tokens in chat).
- Frontend host custom-domain target for `pro` and `app`.
- Backend host custom-domain target for `api`.
- Hosting project verification TXT records, if required.
- Hosting platform's HTTPS certificate status.
- Existing email DNS records that must remain untouched.

## Release gates

Do not switch production traffic, modify existing root-domain records, change nameservers, or enable production authentication/payment callbacks until all hostnames are bound, TLS is valid, audience isolation and cross-origin security tests pass, and the owner explicitly approves the cutover. Keep preview and development PRs separate from production.
