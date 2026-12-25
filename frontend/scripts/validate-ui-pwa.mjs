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
const landing = read("src/pages/LandingPage.jsx");
const styles = read("src/App.css");
const worker = read("public/sw.js");
const manifest = JSON.parse(read("public/manifest.json"));

check("Theme provider wraps application", /<ThemeProvider>[\s\S]*<LanguageProvider>[\s\S]*<AuthProvider>/.test(app));
check("Public landing route exists", /path="\/"[\s\S]*LandingPage/.test(app));
check("Crew route is role-protected", /path="\/crew\/dashboard"[\s\S]*roles=\{\["crew"\]\}/.test(app));
check("Contractor route is role-protected", /path="\/contractor\/dashboard"[\s\S]*roles=\{\["contractor"\]\}/.test(app));
check("Admin route is role-protected", /path="\/admin\/dashboard"[\s\S]*roles=\{\["admin", "super_admin"\]\}/.test(app));
check("Page routes are lazy-loaded behind a shared loading boundary", app.includes('React.lazy(() => import("./pages/LandingPage"))') && app.includes('React.lazy(() => import("./pages/AdminDashboard"))') && app.includes('<React.Suspense fallback={<RouteLoadingFallback />}>'));
check("Map styles load with their components instead of the global entry", !read("src/index.jsx").includes("maplibre-gl/dist/maplibre-gl.css") && !read("src/index.jsx").includes("leaflet/dist/leaflet.css") && mapComponent.includes('import("maplibre-gl/dist/maplibre-gl.css")') && read("src/components/JobMap.jsx").includes('import "leaflet/dist/leaflet.css"'));
check("Crew dashboard uses shared navigation, translations, and map component", /<Navbar/.test(crew) && /useLanguage/.test(crew) && /MapComponent/.test(crew));
check("Contractor dashboard uses shared navigation and map component", /<Navbar/.test(contractor) && /MapComponent/.test(contractor));
check("Map component uses MapLibre with OpenStreetMap attribution", /maplibre-gl/.test(mapComponent) && /tile\.openstreetmap\.org/.test(mapComponent) && /openstreetmap\.org\/copyright/.test(mapComponent));
check("MapLibre JavaScript and CSS load only when the map nears the viewport", !mapComponent.includes('import maplibregl from "maplibre-gl"') && mapComponent.includes('import("maplibre-gl")') && mapComponent.includes('import("maplibre-gl/dist/maplibre-gl.css")') && mapComponent.includes("new IntersectionObserver") && mapComponent.includes('rootMargin: "160px 0px"') && mapComponent.includes('typeof IntersectionObserver === "undefined"'));
check("Admin dashboard retains shared navigation, bilingual labels, and UI fallback setting", /<Navbar/.test(admin) && /useLanguage/.test(admin) && /translate\(t.label\)/.test(admin) && /admin-ui-style-setting/.test(admin) && /uiStyle === "classic"/.test(admin));
check("Modern UI is the fresh-browser default", /readPreference\("tdl_ui_style", "modern", UI_STYLES\)/.test(theme));
check("UI preference accepts only modern/classic", /new Set\(\["modern", "classic"\]\)/.test(theme) && /allowedValues\.has\(value\)/.test(theme));
check("UI preference storage handles unavailable localStorage", /function readPreference/.test(theme) && /catch/.test(theme));
check("Navbar exposes English/Spanish toggle", /toggleLang/.test(navbar) && /lang === "es"/.test(navbar));
check("Public landing page exposes English/Spanish copy and language toggle", /useLanguage/.test(landing) && /landing-language-toggle/.test(landing) && /t\("Find Work Today\."/ .test(landing));
check("Contractor dashboard uses shared English/Spanish translations", /useLanguage/.test(contractor) && /t\("Post Job"/.test(contractor));
check("Language provider restricts supported languages", /SUPPORTED_LANGUAGES = new Set\(\["en", "es"\]\)/.test(language));
check("Spanish dictionary and safe persistence exist", /const ES = \{/.test(language) && /writeLanguage/.test(language));
check("Responsive and reduced-motion styling exists", /@media \(max-width: 767px\)/.test(styles) && /prefers-reduced-motion/.test(styles));
check("PWA offline fallback page exists", exists("public/offline.html"));
check("PWA service worker and manifest exist", exists("public/sw.js") && exists("public/manifest.json"));
check("Manifest icon resolves to an existing public asset", manifest.icons?.length > 0 && manifest.icons.every(icon => exists("public/" + icon.src.replace(/^\//, ""))));
check("Offline navigation falls back to cached app shell or offline page", /request\.mode === "navigate"/.test(worker) && /caches\.match\("\/offline\.html"\)/.test(worker));
check("Authenticated API paths are never added to shared API cache", /CACHEABLE_API_PATHS = new Set/.test(worker) && /if \(!cacheable\)/.test(worker));
check("Public API cache is an explicit allowlist", /\/api\/public\/settings/.test(worker) && /\/api\/public\/verified-contractors/.test(worker) && /\/api\/payments\/plans/.test(worker));
check("Static cache excludes arbitrary user uploads and dynamic same-origin content", /url\.pathname\.startsWith\("\/assets\/"\)/.test(worker) && /if \(!staticAsset\) return/.test(worker));

console.log(`UI/PWA structural acceptance: ${checks.length} checks passed`);
for (const name of checks) console.log(`PASS ${name}`);
