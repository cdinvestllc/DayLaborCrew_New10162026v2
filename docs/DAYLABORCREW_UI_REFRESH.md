# DayLaborCrew UI refresh

## Scope
The visual refresh is implemented on the isolated `chatgpt/vite-migration` branch. It is presentation-only: route definitions, API calls, auth, job matching, notifications, maps, payments, and dashboard data workflows are not intentionally changed.

## Brand system
- Deep Navy: `#0B1D36`
- Raised Navy: `#12294A`
- Safety Yellow: `#E9FF00`
- Electric Cyan: `#26A9E0`
- Sky Blue: `#8CE2FA`
- Light surface: `#F4F7FB`
- Headings: Plus Jakarta Sans
- Interface/body: Inter

The navigation and landing page use the DayLaborCrew crew mark and the “Work. Connect. Grow.” brand line. The mark is supplied as a lightweight SVG asset at `public/daylaborcrew-mark.svg`.

## Reversible UI style switch
The global `ThemeContext` exposes a separate `uiStyle` setting from the light/dark theme:
- `modern` is the default.
- `classic` restores the prior styling layer.
- The setting is saved in browser local storage under `tdl_ui_style`.
- Admin Dashboard → Settings → Interface appearance provides the switch.

This is deliberately browser-local, not a server-wide setting. It allows an administrator to compare the two visual skins without changing other users' experience or writing application configuration to the database.

## Rollback
Use Admin Dashboard → Settings → Interface appearance → Classic UI to revert the current browser immediately. To roll back the code change, revert the UI refresh commits on this branch; do not revert or alter PR #1, `main`, or production.

## Validation
The Vite migration workflow checks that the theme context, admin switch, and brand-mark references remain present and runs the production build. This visual change has not been deployed. Verify all role dashboards, mobile layouts, maps, modals, forms, and accessibility contrast in the preview before considering release.


## Role-by-role validation matrix

| Surface | Source-level review | Browser visual validation |
|---|---|---|
| Public landing page | Brand mark, heading font, shared hero styling, navigation | Pending authenticated preview access |
| Crew dashboard | Shared ThemeProvider, Navbar, cards, job actions, map and status controls retained | Pending preview access |
| Contractor dashboard | Shared ThemeProvider, Navbar, cards, job actions, map and contractor controls retained | Pending preview access |
| Administrator dashboard | Shared ThemeProvider, Navbar, Settings toggle and existing admin sections retained | Pending preview access |
| Shared app shell | ThemeProvider wraps the routed application; light/dark and UI skin preferences remain independent | Pending preview access |
| Mobile layouts | Responsive CSS includes a small-screen hero adjustment and reduced-motion support | Pending device/browser testing |

### Validation boundary

The Vite CI workflow verifies the production bundle, PWA artifacts, default modern preference, admin rollback wiring, and that all three role dashboards retain the shared navigation. These are automated structural checks, not screenshot-based visual regression tests. Final visual acceptance requires a running preview and test logins for crew, contractor, and administrator roles. Do not merge until those checks are completed.
