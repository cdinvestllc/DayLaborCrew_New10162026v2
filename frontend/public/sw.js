/* DayLaborCrew service worker v2.1 — safe offline shell + push */
const CACHE_NAME = "daylaborcrew-shell-v3";
const API_CACHE = "daylaborcrew-public-api-v3";
const STATIC_ASSETS = ["/", "/manifest.json", "/offline.html", "/daylaborcrew-mark.svg"];
const CACHEABLE_API_PATHS = new Set([
  "/api/public/settings",
  "/api/public/verified-contractors",
  "/api/payments/plans"
]);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache each asset independently: one optional asset must not cancel the app shell.
    await Promise.allSettled(STATIC_ASSETS.map(asset => cache.add(asset)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key =>
      key.startsWith("daylaborers-") || key.startsWith("daylaborcrew-")
    ).filter(key => ![CACHE_NAME, API_CACHE].includes(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never cache third-party assets or cross-origin API responses.
  if (url.origin !== self.location.origin || !["http:", "https:"].includes(url.protocol)) return;

  if (url.pathname.startsWith("/api/")) {
    const cacheable = CACHEABLE_API_PATHS.has(url.pathname);
    event.respondWith(fetch(request).then(async response => {
      const control = (response.headers.get("Cache-Control") || "").toLowerCase();
      if (cacheable && response.ok && !control.includes("private") && !control.includes("no-store")) {
        const cache = await caches.open(API_CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    }).catch(async () => {
      if (!cacheable) return new Response(JSON.stringify({detail:"This information requires a connection."}), {
        status: 503, headers: {"Content-Type":"application/json", "Cache-Control":"no-store"}
      });
      return (await caches.match(request)) || new Response(JSON.stringify({detail:"Public information is not available offline."}), {
        status: 503, headers: {"Content-Type":"application/json", "Cache-Control":"no-store"}
      });
    }));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put("/", response.clone());
      }
      return response;
    }).catch(async () => {
      const cached = await caches.match(request) || await caches.match("/");
      return cached || await caches.match("/offline.html") || Response.error();
    }));
    return;
  }

  const staticAsset = url.pathname.startsWith("/assets/")
    || ["/manifest.json", "/daylaborcrew-mark.svg"].includes(url.pathname);
  // Cache only built bundles and explicit public shell files, never arbitrary
  // same-origin uploads, user content, or dynamic HTML endpoints.
  if (!staticAsset) return;

  event.respondWith(caches.match(request).then(cached => {
    const network = fetch(request).then(async response => {
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    });
    return cached || network;
  }));
});

self.addEventListener("push", event => {
  let data = {title:"DayLaborCrew", body:"You have a new notification.", icon:"/daylaborcrew-mark.svg", url:"/"};
  try { if (event.data) data = {...data, ...event.data.json()}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, {
    body:data.body, icon:data.icon || "/daylaborcrew-mark.svg",
    badge:"/daylaborcrew-mark.svg", tag:data.tag || "daylaborcrew-notification",
    requireInteraction:false, data:{url:data.url || "/"}
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  let target = "/";
  try {
    const candidate = new URL(event.notification.data?.url || "/", self.location.origin);
    if (candidate.origin === self.location.origin) target = candidate.href;
  } catch {}
  event.waitUntil(self.clients.matchAll({type:"window", includeUncontrolled:true}).then(windows => {
    const existing = windows.find(client => client.url === target && "focus" in client);
    if (existing) return existing.focus();
    return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
  }));
});
