# DayLaborCrew frontend

The frontend is a React 19 application built with Vite. The production bundle is written to `build/` to preserve the existing CRA artifact directory convention.

## Development

```bash
npm ci --legacy-peer-deps
npm start
```

The Vite development server listens on port 3000.

## Production build and preview

```bash
npm run build
npm run preview
```

The production output is `build/`. The custom PWA service worker remains at `public/sw.js` and is registered at the same-origin path `/sw.js`.

## Browser-facing environment variables

Preferred public browser settings are `VITE_BACKEND_URL`, `VITE_PAYPAL_CLIENT_ID`, and `VITE_VAPID_PUBLIC_KEY`. For compatibility, the Vite config individually bridges only the three exact legacy `REACT_APP_*` names to those public values so existing Emergent settings can continue working during preview validation. The broad `REACT_APP_*` prefix is no longer exposed to the browser. Never put Stripe secrets, PayPal secrets, private VAPID keys, JWT secrets, or other server credentials in browser-prefixed variables.

## Rollback and legacy tooling

This branch is isolated from PR #1. To roll back the migration, return to the PR #1 development branch; this branch intentionally does not expose CRA start/build commands because its HTML and JSX entry points have been moved for Vite.

The legacy CRACO/CRA packages and configuration remain temporarily in the dependency tree only while the Emergent visual-edit integration is investigated. They are not used by the Vite scripts and should not be removed until a supported preview integration or explicit retirement decision is recorded. No frontend Jest tests were found in the tracked source inventory.
