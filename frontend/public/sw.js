/* TheDayLaborers Service Worker v2.0 — Offline + Push */
const CACHE_NAME = "daylaborers-v2";
const API_CACHE = "daylaborers-public-api-v3";

const STATIC_ASSETS = ["/", "/manifest.json", "/offline.html"];

// API routes to cache for offline browsing
const CACHEABLE_API_PATHS = new Set([
  "/api/public/settings",
  "/api/public/verified-contractors",
  "/api/payments/plans"
]);

// ─── Install ──────────────────────────────────────────────────────────────────
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      cache.addAll(STATIC_ASSETS).catch(() => {})
    )
  );
  self.skipWaiting();
});

// ─── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => ![CACHE_NAME, API_CACHE].includes(k)).map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== "GET") return;
  if (!["http:", "https:"].includes(url.protocol)) return;

  // Only explicitly public, non-personal API responses may enter the shared cache.
  // Authenticated endpoints (including /api/jobs/) always require a live network response.
  if (url.pathname.startsWith("/api/")) {
    const isPublicCacheable = CACHEABLE_API_PATHS.has(url.pathname);
    event.respondWith(
      fetch(event.request).then(async (res) => {
        const cacheControl = (res.headers.get("Cache-Control") || "").toLowerCase();
        if (isPublicCacheable && res.ok && !cacheControl.includes("private") && !cacheControl.includes("no-store")) {
          const clone = res.clone();
          const cache = await caches.open(API_CACHE);
          await cache.put(event.request, clone);
        }
        return res;
      }).catch(async () => {
        if (!isPublicCacheable) throw new Error("Authenticated API is unavailable offline");
        const cached = await caches.match(event.request);
        if (cached) return cached;
        throw new Error("Public API is unavailable offline");
      })
    );
    return;
  }

  // Static assets: stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then(cached => {
      const network = fetch(event.request).then(res => {
        if (res.ok) {
          caches.open(CACHE_NAME).then(c => c.put(event.request, res.clone()));
        }
        return res;
      });
      return cached || network;
    })
  );
});

// ─── Push Notifications ───────────────────────────────────────────────────────
self.addEventListener("push", (event) => {
  let data = { title: "TheDayLaborers", body: "You have a new notification.", icon: "/logo192.png", url: "/" };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch {}

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || "/logo192.png",
      badge: "/logo192.png",
      tag: data.tag || "daylaborers-notification",
      requireInteraction: false,
      data: { url: data.url }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(windowClients => {
      const existing = windowClients.find(c => c.url === targetUrl && "focus" in c);
      if (existing) return existing.focus();
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
