import React, { useEffect, useRef, useState, useCallback } from "react";
import { Navigation } from "lucide-react";
import { resolveImageUrl, toLngLat, initials } from "../lib/media";
import "leaflet/dist/leaflet.css";

// OpenFreeMap's public vector style avoids directly hotlinking the volunteer OSM raster tile host.
// Attribution is supplied by the style and displayed by MapLibre.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

const US_CENTER = [-95.7129, 37.0902];

// Haversine distance in miles
function haversine(lat1, lng1, lat2, lng2) {
  const R = 3959;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
export { haversine };

// DOM helpers: popups are built with textContent, never innerHTML, so user data can't inject markup
function el(tag, style = "", text = null) {
  const node = document.createElement(tag);
  if (style) node.style.cssText = style;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function avatarNode(photoUrl, name, size) {
  const fallback = el("div", `width:${size}px;height:${size}px;border-radius:50%;background:#050A30;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:bold;font-size:${Math.round(size * 0.4)}px;flex-shrink:0`, initials(name));
  if (!photoUrl) return fallback;
  const img = el("img", `width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;object-position:center;border:2px solid #0000FF;flex-shrink:0`);
  img.alt = "";
  img.src = photoUrl;
  img.onerror = () => { console.warn("Map image failed:", photoUrl); img.replaceWith(fallback); };
  return img;
}

const TRANSPORT_LABELS = { bike: "Bike", car: "Car", suv_van: "SUV / Van", truck: "Truck", bus: "Bus", rideshare: "Rideshare", other: "Other" };

function crewPopupNode(member, onCrewOffer) {
  const root = el("div", "font-family:Inter,sans-serif;padding:4px 2px;min-width:180px;color:#0f172a");
  const head = el("div", "display:flex;align-items:center;gap:8px;margin-bottom:6px");
  head.appendChild(avatarNode(resolveImageUrl(member.profile_photo), member.name, 34));
  const meta = el("div");
  meta.appendChild(el("strong", "font-size:13px;color:#050A30;display:block", member.name || "Crew member"));
  meta.appendChild(el("span", "font-size:11px;color:#0000FF;font-weight:600;text-transform:capitalize", member.trade || "General Labor"));
  head.appendChild(meta);
  root.appendChild(head);
  const rating = typeof member.rating === "number" && member.rating_count ? member.rating.toFixed(1) : "New";
  root.appendChild(el("p", "font-size:11px;margin:2px 0;color:#334155", `★ ${rating} · ${member.jobs_completed || 0} jobs`));
  if (member.transportation) root.appendChild(el("p", "font-size:11px;margin:2px 0;color:#334155", `Transport: ${TRANSPORT_LABELS[member.transportation] || member.transportation}`));
  if (member.location?.city) root.appendChild(el("p", "font-size:11px;color:#64748b;margin:2px 0", `${member.location.city}${member.location.state ? ", " + member.location.state : ""}`));
  root.appendChild(el("p", `font-size:11px;font-weight:bold;margin:4px 0;color:${member.availability ? "#059669" : "#DC2626"}`, member.availability ? "Available" : "Unavailable"));
  const actions = el("div", "display:flex;gap:6px;margin-top:6px");
  const link = el("a", "flex:1;text-align:center;background:#0000FF;color:#fff;font-size:11px;font-weight:700;padding:6px 8px;border-radius:8px;text-decoration:none", "View Profile");
  link.href = `/profile/${encodeURIComponent(member.id)}`;
  link.setAttribute("data-testid", `map-crew-profile-${member.id}`);
  actions.appendChild(link);
  if (onCrewOffer) {
    const offer = el("button", "flex:1;background:#fff;color:#0000FF;border:1.5px solid #0000FF;font-size:11px;font-weight:700;padding:5px 8px;border-radius:8px;cursor:pointer", "Offer Job");
    offer.type = "button";
    offer.setAttribute("data-testid", `map-crew-offer-${member.id}`);
    offer.addEventListener("click", () => onCrewOffer(member));
    actions.appendChild(offer);
  }
  root.appendChild(actions);
  return root;
}

function jobPopupNode(job) {
  const root = el("div", "font-family:Inter,sans-serif;padding:6px 2px;color:#0f172a");
  const head = el("div", "display:flex;align-items:center;gap:10px;margin-bottom:8px");
  head.appendChild(avatarNode(resolveImageUrl(job.contractor_photo), job.contractor_name, 36));
  const meta = el("div");
  meta.appendChild(el("strong", "font-size:13px;color:#050A30;display:block", job.title));
  meta.appendChild(el("p", "font-size:11px;color:#475569;margin:2px 0", job.contractor_name || ""));
  head.appendChild(meta);
  root.appendChild(head);
  const row = el("div", "display:flex;justify-content:space-between;gap:4px;font-size:12px;margin-bottom:6px");
  row.appendChild(el("span", "color:#0000FF;font-weight:bold", `$${job.pay_rate}/hr`));
  row.appendChild(el("span", "color:#475569;text-transform:capitalize", job.trade || ""));
  root.appendChild(row);
  root.appendChild(el("p", "font-size:11px;color:#64748b;margin:0", `${job.crew_accepted?.length || 0}/${job.crew_needed} crew filled`));
  if (job.location?.city) root.appendChild(el("p", "font-size:11px;color:#64748b;margin:2px 0", job.location.city));
  const tags = el("div", "margin-top:5px;display:flex;gap:4px;flex-wrap:wrap");
  if (job.is_emergency) tags.appendChild(el("span", "background:#FEE2E2;color:#B91C1C;font-size:10px;padding:2px 7px;border-radius:10px;font-weight:bold", "EMERGENCY"));
  if (job.is_featured) tags.appendChild(el("span", "background:#FEF3C7;color:#B45309;font-size:10px;padding:2px 7px;border-radius:10px;font-weight:bold", "FEATURED"));
  root.appendChild(tags);
  return root;
}



function LeafletFallbackMap({
  jobs = [],
  crew = [],
  userLocation,
  onJobClick,
  height,
  distanceFilter,
  flyToCoords,
  onCrewOffer,
  fallbackReason,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const layerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    let map = null;

    const initialize = async () => {
      try {
        const [module, adapter] = await Promise.all([
          import("leaflet"),
          import("@maplibre/maplibre-gl-leaflet"),
        ]);
        const L = module.default || module;
        const maplibreGL = adapter.maplibreGL || adapter.default;
        if (disposed || !containerRef.current) return;

        const center = toLngLat(userLocation);
        if (typeof maplibreGL !== "function") {
          throw new Error("OpenFreeMap's Leaflet vector adapter did not load");
        }

        map = L.map(containerRef.current, {
          zoomControl: true,
          attributionControl: true,
          scrollWheelZoom: true,
          minZoom: 1,
        }).setView(
          center ? [center[1], center[0]] : [39.8283, -98.5795],
          center ? 11 : 4
        );

        // Use OpenFreeMap vector tiles through MapLibre, not OSM's volunteer
        // raster tile server. The adapter preserves Leaflet's controls,
        // markers, popups, and camera behavior for this fallback renderer.
        const vectorLayer = maplibreGL({
          style: MAP_STYLE,
          attributionControl: false,
          maxPitch: 0,
        });
        vectorLayer.addTo(map);

        // OpenFreeMap's style supplies required data attribution. Add its
        // project name visibly in Leaflet's attribution strip as well.
        map.attributionControl?.addAttribution(
          '<a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · © <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        );

        const glMap = vectorLayer.getMaplibreMap?.();
        glMap?.on("error", (event) => {
          console.error("OpenFreeMap vector layer error", event?.error || event);
        });

        mapRef.current = map;
        leafletRef.current = L;
        layerRef.current = L.layerGroup().addTo(map);
        setReady(true);
        requestAnimationFrame(() => {
          if (!disposed && map) map.invalidateSize(true);
        });
      } catch (cause) {
        if (!disposed) {
          console.error("Leaflet fallback map failed to initialize", cause);
          setError(cause?.message || "The compatible map renderer could not initialize");
        }
      }
    };

    initialize();
    return () => {
      disposed = true;
      if (map) map.remove();
      mapRef.current = null;
      leafletRef.current = null;
      layerRef.current = null;
    };
    // Initialize the fallback renderer once per mounted fallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const layer = layerRef.current;
    if (!ready || !map || !L || !layer) return;

    layer.clearLayers();

    const userPoint = toLngLat(userLocation);
    if (userPoint) {
      L.circleMarker([userPoint[1], userPoint[0]], {
        radius: 9,
        color: "#ffffff",
        weight: 3,
        fillColor: "#10B981",
        fillOpacity: 1,
      }).bindPopup(el("div", "font-family:Inter,sans-serif;font-size:12px;font-weight:bold;color:#047857;padding:2px 4px", "Your Location")).addTo(layer);
    }

    jobs.forEach((job) => {
      const point = toLngLat(job.location);
      if (!point) return;
      if (distanceFilter && userPoint &&
          haversine(userPoint[1], userPoint[0], point[1], point[0]) > distanceFilter) return;

      const marker = L.circleMarker([point[1], point[0]], {
        radius: job.is_emergency ? 10 : job.is_featured ? 9 : 8,
        color: "#ffffff",
        weight: 2,
        fillColor: job.is_emergency ? "#EF4444" : job.is_featured ? "#F59E0B" : "#10B981",
        fillOpacity: 0.95,
      });
      marker.bindPopup(jobPopupNode(job));
      if (onJobClick) marker.on("click", () => onJobClick(job));
      marker.addTo(layer);
    });

    crew.forEach((member) => {
      const point = toLngLat(member.location);
      if (!point) return;
      const marker = L.circleMarker([point[1], point[0]], {
        radius: 10,
        color: "#ffffff",
        weight: 3,
        fillColor: "#050A30",
        fillOpacity: 1,
      });
      marker.bindPopup(crewPopupNode(member, onCrewOffer));
      marker.addTo(layer);
    });
  }, [jobs, crew, userLocation, distanceFilter, onJobClick, onCrewOffer, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !flyToCoords) return;
    if (Array.isArray(flyToCoords) && flyToCoords.length >= 2 &&
        Number.isFinite(Number(flyToCoords[0])) && Number.isFinite(Number(flyToCoords[1]))) {
      map.flyTo([Number(flyToCoords[1]), Number(flyToCoords[0])], 13, { duration: 1.4 });
    }
  }, [flyToCoords, ready]);

  const centerOnUser = () => {
    const map = mapRef.current;
    if (!map) return;
    const point = toLngLat(userLocation);
    if (point) {
      map.flyTo([point[1], point[0]], 12, { duration: 1.2 });
      return;
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => mapRef.current?.flyTo([position.coords.latitude, position.coords.longitude], 12, { duration: 1.2 }),
        () => {}
      );
    }
  };

  return (
    <div style={{ height, width: "100%", position: "relative" }}
      className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner">
      <div ref={containerRef} style={{ height: "100%", width: "100%" }} />
      {!ready && !error && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100/90 dark:bg-slate-900/90 text-sm text-slate-600 dark:text-slate-300" role="status" data-testid="map-fallback-loading">
          Loading compatible map…
        </div>
      )}
      {error && (
        <div className="absolute inset-x-3 top-3 z-20 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 shadow dark:border-red-700 dark:bg-red-950 dark:text-red-100" role="alert" data-testid="map-fallback-error">
          Map could not be displayed: {error}
        </div>
      )}
      {ready && (
        <>
          {fallbackReason && (
            <div className="absolute left-3 top-3 z-[500] max-w-[75%] rounded-md bg-white/90 px-2 py-1 text-[11px] text-slate-600 shadow dark:bg-slate-900/90 dark:text-slate-300" data-testid="map-fallback-notice">
              Using compatible map renderer.
            </div>
          )}
          <button
            onClick={centerOnUser}
            title="Center on my location"
            data-testid="center-map-btn"
            className="absolute bottom-4 left-4 z-[500] bg-white dark:bg-slate-800 shadow-lg rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#050A30] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-600 transition-colors">
            <Navigation className="w-4 h-4 text-[#0000FF]" />
            Center Map
          </button>
        </>
      )}
    </div>
  );
}

export default function MapComponent({
  jobs = [],
  crew = [],
  userLocation,
  onJobClick,
  height = "500px",
  distanceFilter = null,
  flyToCoords = null,
  showOnlyContractorJobs = false,
  onCrewOffer = null,
}) {
  const mapContainer = useRef(null);
  const mapRef = useRef(null);
  const mapApiRef = useRef(null);
  const markersRef = useRef([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState("");
  const prevFlyTo = useRef(null);
  const fallbackStartedRef = useRef(false);

  // Center map on user location
  const centerOnUser = useCallback(() => {
    if (!mapRef.current) return;
    if (toLngLat(userLocation)) {
      mapRef.current.flyTo({ center: toLngLat(userLocation), zoom: 12, speed: 1.5 });
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 12, speed: 1.5 }),
        () => {}
      );
    }
  }, [userLocation]);

  // Load MapLibre only when the map approaches the viewport.
  useEffect(() => {
    const container = mapContainer.current;
    if (!container || mapRef.current) return;

    let disposed = false;
    let observer = null;

    const initializeMap = async () => {
      try {
        setMapError("");
        const mapApi = await import("./maps/maplibreEngine");
        if (typeof mapApi.Map !== "function") throw new Error("MapLibre renderer is unavailable");
        if (disposed || !mapContainer.current || mapRef.current) return;

        mapApiRef.current = mapApi;
        const map = new mapApi.Map({
          container: mapContainer.current,
          style: MAP_STYLE,
          center: toLngLat(userLocation) || US_CENTER,
          zoom: toLngLat(userLocation) ? 11 : 4,
          maxBounds: [[-180, -85], [180, 85]],
          attributionControl: true,
        });

        mapRef.current = map;
        let didLoad = false;

        // Navigation controls (zoom in/out + compass)
        map.addControl(new mapApiRef.current.NavigationControl({ showCompass: true, showZoom: true }), "top-right");

        // Geolocate control
        map.addControl(new mapApiRef.current.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
          trackUserLocation: false,
          showAccuracyCircle: false,
        }), "top-right");

        map.on("load", () => {
          if (disposed) return;
          didLoad = true;
          setMapReady(true);
          setMapError("");
          // The dashboard grid can finish sizing after MapLibre initializes.
          requestAnimationFrame(() => { if (!disposed) map.resize(); });
        });
        map.on("error", (e) => {
          // OSM can throttle individual tiles; keep the map usable in that case.
          if (e?.error?.status === 429) return;
          if (!disposed && !didLoad && !fallbackStartedRef.current) {
            fallbackStartedRef.current = true;
            const detail = e?.error?.message || "MapLibre could not initialize";
            console.error("MapLibre initialization failed; switching to Leaflet", e?.error || e);
            try { map.remove(); } catch {}
            if (mapRef.current === map) mapRef.current = null;
            mapApiRef.current = null;
            setMapError(detail);
          }
        });
      } catch (error) {
        if (!disposed && !fallbackStartedRef.current) {
          fallbackStartedRef.current = true;
          console.error("MapLibre initialization failed; switching to Leaflet", error);
          try { mapRef.current?.remove(); } catch {}
          mapRef.current = null;
          mapApiRef.current = null;
          setMapError(error?.message || "MapLibre could not initialize");
        }
      }
    };

    if (typeof IntersectionObserver === "undefined") {
      initializeMap();
    } else {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer?.disconnect();
          observer = null;
          initializeMap();
        }
      }, { rootMargin: "160px 0px", threshold: 0.01 });
      observer.observe(container);
    }

    return () => {
      disposed = true;
      observer?.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      mapApiRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FlyTo on coords change
  useEffect(() => {
    if (!mapRef.current || !flyToCoords) return;
    const key = `${flyToCoords[0]},${flyToCoords[1]}`;
    if (prevFlyTo.current === key) return;
    prevFlyTo.current = key;
    mapRef.current.flyTo({ center: flyToCoords, zoom: 13, speed: 1.4 });
  }, [flyToCoords]);

  // Fly to user location when it becomes available
  useEffect(() => {
    const target = toLngLat(userLocation);
    if (!mapRef.current || !target || !mapReady) return;
    mapRef.current.flyTo({ center: target, zoom: 11, speed: 1.2 });
  }, [userLocation, mapReady]);

  // Render markers
  useEffect(() => {
    if (!mapRef.current || !mapReady || !mapApiRef.current) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const map = mapRef.current;
    const add = (marker) => { marker.addTo(map); markersRef.current.push(marker); };

    const userLngLat = toLngLat(userLocation);
    if (userLngLat) {
      const dot = el("div", "width:18px;height:18px;background:#10B981;border-radius:50%;border:3px solid white;box-shadow:0 0 0 6px rgba(16,185,129,0.25);cursor:default");
      dot.title = "Your Location";
      add(new mapApiRef.current.Marker({ element: dot }).setLngLat(userLngLat)
        .setPopup(new mapApiRef.current.Popup({ offset: 14, closeButton: false }).setDOMContent(
          el("div", "font-family:Inter,sans-serif;font-size:12px;font-weight:bold;color:#047857;padding:2px 4px", "Your Location"))));
    }

    jobs.forEach((job) => {
      const lngLat = toLngLat(job.location);
      if (!lngLat) return;
      if (distanceFilter && userLngLat && haversine(userLngLat[1], userLngLat[0], lngLat[1], lngLat[0]) > distanceFilter) return;
      const color = job.is_emergency ? "#EF4444" : job.is_featured ? "#F59E0B" : "#10B981";
      const size = job.is_emergency ? 36 : job.is_featured ? 32 : 28;
      const pin = el("div", `width:${size}px;height:${size}px;background:${color};border-radius:50% 50% 50% 0;transform:rotate(-45deg);border:3px solid white;box-shadow:0 3px 10px rgba(0,0,0,0.35);cursor:pointer;transition:transform 0.15s`);
      pin.setAttribute("data-testid", `map-job-marker-${job.id}`);
      pin.addEventListener("mouseenter", () => { pin.style.transform = "rotate(-45deg) scale(1.2)"; });
      pin.addEventListener("mouseleave", () => { pin.style.transform = "rotate(-45deg) scale(1)"; });
      if (onJobClick) pin.addEventListener("click", () => onJobClick(job));
      add(new mapApiRef.current.Marker({ element: pin }).setLngLat(lngLat)
        .setPopup(new mapApiRef.current.Popup({ offset: 24, maxWidth: "240px" }).setDOMContent(jobPopupNode(job))));
    });

    crew.forEach((member) => {
      const lngLat = toLngLat(member.location);
      if (!lngLat) return;
      const base = "width:36px;height:36px;border-radius:50%;border:3px solid #7EC8E3;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,0.3);background:#050A30;display:flex;align-items:center;justify-content:center;color:white;font-weight:bold;font-size:13px;overflow:hidden";
      const dot = el("div", base);
      dot.setAttribute("data-testid", `map-crew-marker-${member.id}`);
      const photo = resolveImageUrl(member.profile_photo);
      if (photo) {
        const img = el("img", "width:100%;height:100%;object-fit:cover;object-position:center;display:block");
        img.alt = "";
        img.src = photo;
        img.onerror = () => { console.warn("Crew marker image failed:", photo); img.remove(); dot.textContent = initials(member.name); };
        dot.appendChild(img);
      } else {
        dot.textContent = initials(member.name);
      }
      add(new mapApiRef.current.Marker({ element: dot }).setLngLat(lngLat)
        .setPopup(new mapApiRef.current.Popup({ offset: 18, closeButton: true, maxWidth: "240px" }).setDOMContent(crewPopupNode(member, onCrewOffer))));
    });
    return () => { markersRef.current.forEach((m) => m.remove()); markersRef.current = []; };
  }, [jobs, crew, userLocation, mapReady, distanceFilter, onJobClick, onCrewOffer]);

  return (
    <div style={{ height, width: "100%", position: "relative" }}
      className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner">
      {mapError ? (
        <LeafletFallbackMap
          jobs={jobs}
          crew={crew}
          userLocation={userLocation}
          onJobClick={onJobClick}
          height={height}
          distanceFilter={distanceFilter}
          flyToCoords={flyToCoords}
          onCrewOffer={onCrewOffer}
          fallbackReason={mapError}
        />
      ) : (
        <>
          <div ref={mapContainer} style={{ height: "100%", width: "100%" }} />
          {!mapReady && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 dark:bg-slate-900/90 text-sm text-slate-600 dark:text-slate-300" role="status" data-testid="map-loading">
              Loading map…
            </div>
          )}
        </>
      )}

      {/* Center map button */}
      {!mapError && mapReady && (
        <button
          onClick={centerOnUser}
          title="Center on my location"
          data-testid="center-map-btn"
          className="absolute bottom-4 left-4 z-10 bg-white dark:bg-slate-800 shadow-lg rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#050A30] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-600 transition-colors"
          style={{ pointerEvents: "all" }}>
          <Navigation className="w-4 h-4 text-[#0000FF]" />
          Center Map
        </button>
      )}
    </div>
  );
}
