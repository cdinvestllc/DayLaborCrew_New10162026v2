import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const exists = file => fs.existsSync(path.join(root, file));
const checks = [];

function check(name, condition, detail) {
  assert.ok(condition, detail || name);
  checks.push(name);
}

const app = read("src/App.jsx");
const theme = read("src/contexts/ThemeContext.jsx");
const language = read("src/contexts/LanguageContext.jsx");
const navbar = read("src/components/Navbar.jsx");
const admin = read("src/pages/AdminDashboard.jsx");
const crew = read("src/pages/CrewDashboard.jsx");
const contractor = read("src/pages/ContractorDashboard.jsx");
const mapComponent = read("src/components/MapComponent.jsx");
const maplibreEngine = read("src/components/maps/maplibreEngine.js");
const adminPage = read("src/pages/AdminDashboard.jsx");
const adminFeatures = read("src/pages/admin/AdminFeatureTabs.jsx");
const adminCharts = read("src/pages/admin/AdminOverviewCharts.jsx");
const adminMapTab = read("src/pages/admin/AdminMapTab.jsx");
const verifiedPage = read("src/pages/VerifiedContractorsPage.jsx");
const verifiedMap = read("src/components/maps/VerifiedContractorsMap.jsx");
const landing = read("src/pages/LandingPage.jsx");
const styles = read("src/App.css");
const componentTokens = read("src/index.css");
const brandMark = read("public/daylaborcrew-mark.svg");
const worker = read("public/sw.js");
const manifest = JSON.parse(read("public/manifest.json"));
const proManifest = JSON.parse(read("public/manifest-pro.json"));
const clientManifest = JSON.parse(read("public/manifest-client.json"));

check("Theme provider wraps application", /<ThemeProvider>[\s\S]*<LanguageProvider>[\s\S]*<AuthProvider>/.test(app));
check("Public landing route exists", /path="\/"[\s\S]*LandingPage/.test(app));
check("Crew route is role-protected", /path="\/crew\/dashboard"[\s\S]*roles=\{\["crew"\]\}/.test(app));
check("Contractor route is role-protected", /path="\/contractor\/dashboard"[\s\S]*roles=\{\["contractor"\]\}/.test(app));
check("Admin route is role-protected", /path="\/admin\/dashboard"[\s\S]*roles=\{\["admin", "super_admin"\]\}/.test(app));
check("Page routes are lazy-loaded behind a shared loading boundary", app.includes('React.lazy(() => import("./pages/LandingPage"))') && app.includes('React.lazy(() => import("./pages/AdminDashboard"))') && app.includes('<React.Suspense fallback={<RouteLoadingFallback />}>'));
check("Map styles load with their components instead of the global entry", !read("src/index.jsx").includes("maplibre-gl/dist/maplibre-gl.css") && !read("src/index.jsx").includes("leaflet/dist/leaflet.css") && maplibreEngine.includes('import "maplibre-gl/dist/maplibre-gl.css"') && read("src/components/JobMap.jsx").includes('import "leaflet/dist/leaflet.css"'));
check("Crew dashboard uses shared navigation, translations, and map component", /<Navbar/.test(crew) && /useLanguage/.test(crew) && /MapComponent/.test(crew));
check("Contractor dashboard uses shared navigation and map component", /<Navbar/.test(contractor) && /MapComponent/.test(contractor));
check("Map component uses OpenFreeMap for MapLibre and the exact compliant OSM fallback URL", mapComponent.includes("https://tiles.openfreemap.org/styles/positron") && mapComponent.includes("https://tile.openstreetmap.org/{z}/{x}/{y}.png") && !mapComponent.includes("{s}.tile.openstreetmap.org") && /openstreetmap\.org\/copyright/.test(mapComponent));
check("MapLibre worker is bundled through Vite before a map is created", maplibreEngine.includes("setWorkerUrl(workerUrl)") && maplibreEngine.includes("maplibre-gl-worker.mjs?worker&url"));
check("MapLibre JavaScript and CSS load only when the map nears the viewport", mapComponent.includes('import("./maps/maplibreEngine")') && maplibreEngine.includes('from "maplibre-gl"') && maplibreEngine.includes('import "maplibre-gl/dist/maplibre-gl.css"') && mapComponent.includes("new IntersectionObserver") && mapComponent.includes('rootMargin: "160px 0px"') && mapComponent.includes('typeof IntersectionObserver === "undefined"'));
check("Admin dashboard retains shared navigation, bilingual labels, and UI fallback setting", /<Navbar/.test(admin) && /useLanguage/.test(admin) && /translate\(t.label\)/.test(admin) && /admin-ui-style-setting/.test(admin) && /uiStyle === "classic"/.test(admin));
check("Admin secondary tabs are isolated in a lazy feature module", ["JobsTab", "TradesTab", "CMSTab", "AdsTab", "BulkEmailTab", "ActivityLogTab", "ExportTab", "CouponsTab", "AdminMessagesTab", "VerifiedContractorsAdminSection"].every(name => adminPage.includes(`React.lazy(() => import("./admin/AdminFeatureTabs").then(m => ({ default: m.${name} })))`) && adminFeatures.includes(`function ${name}(`)));
check("Admin overview charts isolate Recharts from the dashboard shell", adminPage.includes('React.lazy(() => import("./admin/AdminOverviewCharts"))') && !adminPage.includes('from "recharts"') && adminCharts.includes('from "recharts"'));
check("Admin map monitor and Leaflet CSS load in a separate tab chunk", adminPage.includes('React.lazy(() => import("./admin/AdminMapTab"))') && adminMapTab.includes('import "leaflet/dist/leaflet.css"'));
check("Verified contractor map view is lazy-loaded separately from list UI", verifiedPage.includes('React.lazy(() => import("../components/maps/VerifiedContractorsMap"))') && !verifiedPage.includes('import("maplibre-gl")') && verifiedMap.includes('import("../../components/maps/maplibreEngine")'));
check("MapLibre modules use named API exports rather than the default namespace", mapComponent.includes('const mapApi = await import("./maps/maplibreEngine")') && verifiedMap.includes('const mapApi = await import("../../components/maps/maplibreEngine")') && maplibreEngine.includes('import {') && maplibreEngine.includes('from "maplibre-gl"') && !maplibreEngine.includes("default"));
check("Modern UI is the fresh-browser default", /readPreference\("tdl_ui_style", "modern", UI_STYLES\)/.test(theme));
check("UI preference accepts only modern/classic", /new Set\(\["modern", "classic"\]\)/.test(theme) && /allowedValues\.has\(value\)/.test(theme));
check("UI preference storage handles unavailable localStorage", /function readPreference/.test(theme) && /catch/.test(theme));
check("Navbar exposes English/Spanish toggle", /toggleLang/.test(navbar) && /lang === "es"/.test(navbar));
check("Public landing page exposes English/Spanish task-help copy and language toggle", /useLanguage/.test(landing) && /landing-language-toggle/.test(landing) && /t\("Need a Helping Hand\?"\)/.test(landing) && /t\("Ready to Earn\?"\)/.test(landing));
check("Contractor dashboard uses shared English/Spanish translations", /useLanguage/.test(contractor) && /t\("Post Job"/.test(contractor));
check("Language provider restricts supported languages", /SUPPORTED_LANGUAGES = new Set\(\["en", "es"\]\)/.test(language));
check("Spanish dictionary and safe persistence exist", /const ES = \{/.test(language) && /writeLanguage/.test(language));
check("Responsive and reduced-motion styling exists", /@media \(max-width: 767px\)/.test(styles) && /prefers-reduced-motion/.test(styles));
check("Modern UI uses the approved DayLaborCrew brand palette", ["#050A30", "#0000FF", "#7EC8E3", "#EED202"].every(color => styles.includes(color)) && brandMark.includes("#EED202") && brandMark.includes("#050A30"));
check("Crew and contractor dashboards collapse before narrow-screen overflow", styles.includes("@media (max-width: 1199px)") && crew.includes("crew-dashboard__layout") && contractor.includes("contractor-dashboard__layout"));
check("Shared shadcn component tokens use the DayLaborCrew palette", componentTokens.includes("--primary: 240 100% 50%") && componentTokens.includes("--accent: 54 97% 47%") && componentTokens.includes("--background: 228 81% 10%"));
check("All three PWA manifests use the approved navy theme", manifest.theme_color === "#050A30" && proManifest.theme_color === "#050A30" && clientManifest.theme_color === "#050A30");
check("PWA offline fallback page exists", exists("public/offline.html"));
check("PWA service worker and manifest exist", exists("public/sw.js") && exists("public/manifest.json"));
check("Manifest icon resolves to an existing public asset", manifest.icons?.length > 0 && manifest.icons.every(icon => exists("public/" + icon.src.replace(/^\//, ""))));
check("Offline navigation falls back to cached app shell or offline page", /request\.mode === "navigate"/.test(worker) && /caches\.match\("\/offline\.html"\)/.test(worker));
check("Authenticated API paths are never added to shared API cache", /CACHEABLE_API_PATHS = new Set/.test(worker) && /if \(!cacheable\)/.test(worker));
check("Public API cache is an explicit allowlist", /\/api\/public\/settings/.test(worker) && /\/api\/public\/verified-contractors/.test(worker) && /\/api\/payments\/plans/.test(worker));
check("Static cache excludes arbitrary user uploads and dynamic same-origin content", /url\.pathname\.startsWith\("\/assets\/"\)/.test(worker) && /if \(!staticAsset\) return/.test(worker));

console.log(`UI/PWA structural acceptance: ${checks.length} checks passed`);
for (const name of checks) console.log(`PASS ${name}`);
