import React, { useEffect, useRef, useState } from "react";
import { toLngLat } from "../../lib/media";

export default function VerifiedContractorsMap({ contractors, onSelect, selected }) {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef([]);
  const libRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [maplibreModule] = await Promise.all([import("maplibre-gl"), import("maplibre-gl/dist/maplibre-gl.css")]);
      const { Map, NavigationControl, GeolocateControl } = maplibreModule;
      if (cancelled || !mapRef.current || mapInstance.current) return;
      libRef.current = { Marker: maplibreModule.Marker, LngLatBounds: maplibreModule.LngLatBounds };
      const map = new Map({
        container: mapRef.current,
        style: {
          version: 8,
          sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256,
            attribution: "© <a href='https://www.openstreetmap.org/copyright' target='_blank'>OpenStreetMap</a> contributors" } },
          layers: [{ id: "osm", type: "raster", source: "osm" }],
        },
        center: [-98.5795, 39.8283],
        zoom: 3.5,
        maxBounds: [[-180, -85], [180, 85]],
      });
      map.addControl(new NavigationControl(), "top-right");
      map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), "top-right");
      map.on("load", () => { map.resize(); setReady(true); });
      mapInstance.current = map;
    })().catch(err => console.error("Map failed to initialise", err));
    return () => {
      cancelled = true;
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    const mapApi = libRef.current;
    if (!ready || !map || !mapApi) return;
    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];
    const bounds = new mapApi.LngLatBounds();
    contractors.forEach(c => {
      const lngLat = toLngLat(c.location);
      if (!lngLat) return;
      const isSel = selected?.id === c.id;
      const label = document.createElement("button");
      label.type = "button";
      label.style.cssText = `background:${isSel ? "#0000FF" : "#050A30"};color:#fff;padding:4px 10px;border-radius:12px;font-size:11px;font-weight:700;white-space:nowrap;border:2px solid ${isSel ? "#7EC8E3" : "#0000FF"};box-shadow:0 2px 6px rgba(0,0,0,0.3);cursor:pointer`;
      label.textContent = c.company_name || c.name;
      label.setAttribute("data-testid", `verified-marker-${c.id}`);
      label.addEventListener("click", () => onSelect(c));
      markersRef.current.push(new mapApi.Marker({ element: label }).setLngLat(lngLat).addTo(map));
      bounds.extend(lngLat);
    });
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 60, maxZoom: 11, duration: 600 });
  }, [ready, contractors, selected, onSelect]);

  return (
    <div ref={mapRef} className="w-full h-full min-h-[400px] rounded-xl overflow-hidden" data-testid="verified-map-view" />
  );
}
