# DayLaborCrew Pro and Client App Boundaries

## Product identities

| App | Audience | Current authenticated role | PWA identity |
|---|---|---|---|
| DayLaborCrew Daily Laborers | Daily laborers and subcontractor Pros | `crew` | `/manifest-pro.json` |
| DayLaborCrew | Contractors, homeowners, property managers, and other clients | `contractor` | `/manifest-client.json` |

The existing internal role values remain unchanged to preserve authentication, billing, jobs, matching, and existing role workflows. Homeowners and property managers remain client-side accounts under the existing `contractor` permission role; this change does not invent new account types.

## App boundary rules

- The Pro app opens the worker dashboard and exposes worker profile editing, availability, job discovery, applications, and Pro-to-client messaging.
- The client app opens the client dashboard and exposes task/job posting, worker discovery, worker profiles, favorites, offers, and client-to-Pro messaging.
- A Pro can view a client profile when relevant to a marketplace interaction, but cannot browse another Pro's profile through the cross-app public-profile view.
- A client can view a Pro profile, but cannot browse another client profile through the cross-app public-profile view.
- Marketplace conversations are strictly between one `crew` account and one `contractor` account. Admin and advertiser roles cannot use this inbox.
- Backend authorization is authoritative; hiding a button or route is not treated as a security boundary.
- Admin-to-user messages remain in the existing admin messaging collection and UI. Marketplace conversations use a separate collection and API so the existing message behavior and records are preserved.

## Messaging and profile experience

The conversation workspace includes:
- Inbox and conversation list, subject, initial message, replies, read/unread state, and in-app notifications.
- A profile panel beside the conversation on desktop and a collapsible profile panel on mobile.
- Profile photo or business logo, name/business name, trade, location at city/state level, online/offline presence, availability, rating, completed-job count, skills, credentials/certifications, portfolio photos, and recent reviews when available.
- Client business details when the client has provided them: website, years in business, team size, pricing information, and customer Q&A.
- Private contact details remain governed by the existing contact-access policy. Messaging does not itself reveal a phone number, email address, or exact address.
- DayLaborCrew Verified remains an account/profile review badge and must never be presented as a background check.

## PWA distribution boundary

Separate Pro and client web-app manifests have been added and the app switches manifest identity and browser title after authentication based on the account role. Both identities currently share the existing frontend codebase, API, and deployment origin. They are separate role-specific PWA identities, not yet independently hosted domains or native App Store / Play Store binaries. Separate hostnames, signing/package IDs, store listings, and production distribution require the deployment domains and store ownership/configuration to be supplied and validated before release.

## Source inspiration

The two supplied Thumbtack conversation screenshots informed the profile panel: profile photo/name, online presence, credentials, portfolio, ratings/reviews, service details, business website, years in business, hiring history/team size, and customer Q&A. The examples are used as product inspiration only; no third-party contact data or profile content is copied into DayLaborCrew.
