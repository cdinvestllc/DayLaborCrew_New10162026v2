# Frontend build-tool migration assessment: CRA/CRACO to Vite

Date: 2026-12-24
Repository: `cdinvestllc/DayLaborCrew_New10162026v2`
Target branch: `chatgpt/crew-management-development`
Status: investigation only; no runtime/build configuration changed by this assessment.

## Executive recommendation

Migrate the frontend from Create React App 5 / CRACO 7 to Vite in a dedicated, reversible branch/PR. Keep React 19, React DOM, application components, routes, API clients, Tailwind, PostCSS, and the existing public service worker unchanged in the first migration. Do not combine the build-tool migration with UI redesign, dependency major upgrades, service-worker redesign, or payment changes.

The current CRA dependency tree reports 39 audit advisories (9 low, 11 moderate, 19 high) in the latest completed CI audit (2026-12-24). Production-only npm audit passed in the preceding validated run, and the production build compiled successfully. The migration is primarily intended to remove the legacy CRA/Jest/Webpack/Workbox development-tool dependency tree, not to claim that all application runtime dependencies are vulnerability-free.

## Repository facts verified

- `frontend/package.json` uses `craco start`, `craco build`, and `craco test`; `react-scripts@5.0.1` and `@craco/craco@^7.1.0` are dev dependencies.
- React and React DOM are already on the React 19 line. The app entry is `frontend/src/index.js` and uses `ReactDOM.createRoot`.
- `frontend/craco.config.js` supplies the `@` alias to `src`, configures React Hooks ESLint rules, changes Webpack watch exclusions, optionally adds a custom Webpack health-check plugin/endpoints, and wraps the development config with Emergent's `@emergentbase/visual-edits/craco` integration.
- `frontend/jsconfig.json` maps `@/*` to `src/*`; preserve this editor mapping and add the matching Vite resolve alias.
- Tailwind scans `src/**/*.{js,jsx,ts,tsx}` and `public/index.html`; PostCSS uses Tailwind and Autoprefixer. Both can remain with Vite.
- `frontend/public/index.html` is currently a CRA template. It contains the root mount, PWA manifest/icon metadata, external Emergent script, PostHog bootstrap, and an inline registration of `/sw.js`. Vite requires this HTML to become the application entry and its CRA-only placeholders/comments must be reviewed.
- `frontend/public/sw.js` is a hand-maintained service worker handling offline caching and push notifications. It is a public static asset, not CRA's generated Workbox service worker. Preserve its URL and registration path exactly in the first migration; do not replace it with a Vite PWA plugin as part of this change.
- `frontend/public/manifest.json` uses root-relative URLs and can remain in place for the first migration.
- `frontend/README.md` is the default CRA guide and should be replaced with the actual Vite commands after successful cutover.
- Current CI installs via committed `frontend/package-lock.json` with `npm ci --legacy-peer-deps`, runs production and full dependency audits, and calls `npm run build`. CI must be updated in the same migration PR to stop installing CRA/CRACO and to validate the Vite production output.

## Required compatibility work

1. **HTML entry and static assets**
   - Move/convert the HTML entry to `frontend/index.html` (Vite root) while retaining the current title, metadata, manifest/icon references, external scripts, PostHog initialization, and `#root` mount.
   - Replace CRA-only `%PUBLIC_URL%` placeholders with Vite-compatible root paths or `%BASE_URL%` where appropriate.
   - Confirm the explicit `/sw.js` URL remains at the same origin/path after deployment. Keep `sw.js` and manifest under `public/`.
2. **Environment variables**
   - Search the entire frontend for `process.env.REACT_APP_*`, `process.env.NODE_ENV`, and CRA-only globals before migration.
   - Map public build-time variables to `import.meta.env.VITE_*`; update deployment/preview variable names only after documenting every existing consumer. Never expose server secrets through Vite-prefixed variables.
   - Vite's `import.meta.env.DEV/PROD/MODE` replaces CRA mode checks. Do not perform a blind global replacement without a source inventory.
3. **Aliases and CSS**
   - Configure Vite `resolve.alias` for `@` to `frontend/src`; keep jsconfig path mapping.
   - Retain Tailwind 3, existing Tailwind config, PostCSS, CSS entry imports, Leaflet CSS, and MapLibre CSS. Verify the built CSS includes all dynamic/class-based styles used by the UI.
4. **Emergent integrations and health check**
   - The CRACO visual-edits wrapper is a real development-only integration. Confirm whether the current Emergent preview requires it before removing the package; if required, identify a Vite-compatible integration or retain a separate preview-only bridge. Do not silently disable visual editing.
   - The optional health-check implementation is Webpack/CRACO-specific. Determine whether `ENABLE_HEALTH_CHECK` is used by the hosting/preview environment. If required, port its behavior to Vite middleware or an independent health endpoint; otherwise document why it is not needed. Do not carry Webpack-specific code into Vite.
5. **Tests and lint**
   - CRA's `craco test` implies Jest/react-scripts test infrastructure. Inventory any frontend tests, setup files, Jest mocks, and testing-library usage before choosing Vitest. If tests exist, port their config/setup and run them; do not silently drop the test command.
   - Keep ESLint independent of the bundler. Preserve the existing ESLint configuration and React Hooks rules; verify lint can run without react-scripts/CRACO.
6. **Dependency and lockfile hygiene**
   - Remove `react-scripts`, `@craco/craco`, `cra-template`, and CRA-only compatibility packages only after all references are removed and the Vite build passes.
   - Add pinned/compatible Vite and React plugin versions, and Vitest only if tests need it. Regenerate and commit the npm lockfile using the repository's established npm workflow.
   - Avoid `npm audit fix --force`. Re-run `npm audit`, `npm audit --omit=dev`, and inspect any remaining advisories. A Vite migration is not a blanket waiver for runtime vulnerabilities.
7. **Deployment output**
   - CRA emits `build/`; Vite emits `dist/` by default. Update every deployment, preview, Docker, hosting, and artifact reference to the chosen output directory in the same PR, or configure Vite to emit `build/` temporarily to minimize hosting changes. Prefer the temporary `build/` output for the first low-risk cutover if hosting configuration cannot be verified.
   - Confirm SPA fallback routing still serves the HTML entry for React Router paths.

## Proposed phased execution and acceptance gates

### Phase 0 — inventory (before code changes)
- Search tracked frontend source/config/deployment files for CRA globals, public URL placeholders, Jest config/setup/tests, Webpack/CRACO imports, health-check environment variables, and assumptions about the `build/` directory.
- Inspect deployment and Emergent preview configuration to identify output-directory and dev-server expectations.
- Record baseline routes, API proxy behavior, source maps, bundle size, and service-worker behavior.

### Phase 1 — isolated Vite build PR
- Add Vite configuration with React plugin, `@` alias, existing PostCSS/Tailwind, and a deliberate output directory.
- Convert HTML entry and environment-variable access.
- Preserve public assets and service-worker URL.
- Port required preview visual-edit/health-check integrations or document a verified alternative.
- Remove CRA/CRACO only when no remaining references exist.
- Update CI and README; regenerate lockfile.

### Phase 2 — validation
- `npm ci` from the committed lockfile.
- Production build succeeds; inspect output for expected assets, manifest, and `sw.js`.
- Start dev server and confirm proxy/API routing, refresh/deep links, asset paths, and environment configuration.
- Run all frontend unit/component tests (or add a smoke suite if none currently exist).
- Verify login, role-specific dashboards, job creation/acceptance, maps, media uploads, Stripe/PayPal checkout initiation, notification UI, and bilingual English/Spanish rendering using isolated test accounts/sandbox providers.
- Verify PWA install/update/offline behavior and push subscription registration; do not claim push delivery until an actual notification is received with the rotated VAPID pair.
- Run production-only and full npm audits; record remaining issues with package paths and exploitability.
- Compare production bundle size and browser console/network errors against baseline.

### Phase 3 — controlled rollout
- Keep the migration on a separate branch/PR until all acceptance gates pass.
- Do not merge, deploy, change production traffic, or alter user/payment data as part of this investigation.
- Retain the CRA build path as a rollback reference until the Vite preview is validated end-to-end.

## Known blockers / information not verified in this investigation

- Authenticated Emergent preview access and hosting configuration were unavailable; output directory, dev-server integration, and preview visual-edit dependency cannot yet be confirmed.
- Full source-level searches for CRA globals and test files remain a required Phase 0 task; GitHub code-search results did not provide usable matches in this repository context.
- No Vite code, dependency changes, or runtime changes have been applied by this investigation.
- Actual Stripe/PayPal browser journeys, PWA push delivery with the rotated keys, and authenticated role testing remain separate release gates.

## Recommendation

Proceed with Phase 0 inventory and a dedicated Vite migration PR only after the hosting output-directory and Emergent preview integration questions are answered. A conservative initial configuration that emits to `build/` reduces deployment risk. Keep the existing `public/sw.js` and all business logic untouched. This is a controlled migration, not a visual redesign or feature rewrite.
