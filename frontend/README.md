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

The migration temporarily preserves the existing public variable names so the Emergent preview environment does not need an immediate variable rename:

- `REACT_APP_BACKEND_URL`: public API origin.
- `REACT_APP_PAYPAL_CLIENT_ID`: public PayPal client ID.
- `REACT_APP_VAPID_PUBLIC_KEY`: public VAPID key used for browser push subscription.

Vite exposes only `VITE_*` and `REACT_APP_*` values to browser code. Never place Stripe secrets, PayPal secrets, private VAPID keys, JWT secrets, or other server credentials in either prefix.

## Temporary CRA rollback commands

The existing CRA/CRACO toolchain is retained temporarily while Emergent visual-edit compatibility is verified:

- `npm run start:cra`
- `npm run build:cra`
- `npm test` (legacy CRACO/Jest command; no frontend Jest tests were found in the tracked source inventory)

Do not remove CRA/CRACO dependencies until the Vite preview is verified and the visual-edit integration has a supported replacement or an explicit retirement decision.
