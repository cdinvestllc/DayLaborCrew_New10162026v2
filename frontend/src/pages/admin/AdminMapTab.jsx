import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Map, RefreshCw } from "lucide-react";
import "leaflet/dist/leaflet.css";
const API = `${import.meta.env.REACT_APP_BACKEND_URL}/api`;

function MapTab() {
  const [mapData, setMapData] = useState(null);
  const [loading, setLoading] = useState(true);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);

  useEffect(() => {
    axios.get(`${API}/admin/map-data`)
      .then(r => setMapData(r.data))
      .catch(() => toast.error("Failed to load map data"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!mapData || loading) return;
    if (typeof window === "undefined") return;

    const L = require("leaflet");
    if (leafletRef.current) {
      leafletRef.current.remove();
      leafletRef.current = null;
    }

    const map = L.map("admin-map", { center: [25.7617, -80.1918], zoom: 11 });
    leafletRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);

    // Job markers
    (mapData.jobs || []).forEach(job => {
      if (!job.location?.lat) return;
      const marker = L.circleMarker([job.location.lat, job.location.lng], {
        radius: 10, color: "#0000FF", fillColor: "#0000FF", fillOpacity: 0.8, weight: 2
      }).addTo(map);
      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = String(job.title ?? "Untitled job");
      const details = document.createElement("div");
      details.textContent = `Status: ${String(job.status ?? "Unknown")} · Pay: ${String(job.pay_rate ?? "—")}/hr`;
      popup.append(title, details);
      marker.bindPopup(popup);
    });

    // Crew markers
    (mapData.crew || []).forEach(crew => {
      if (!crew.location?.lat) return;
      const marker = L.circleMarker([crew.location.lat, crew.location.lng], {
        radius: 7, color: "#10B981", fillColor: "#10B981", fillOpacity: 0.9, weight: 2
      }).addTo(map);
      const popup = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = String(crew.name ?? "Crew member");
      const details = document.createElement("div");
      details.textContent = `Trade: ${String(crew.trade ?? "Not specified")} · ${crew.availability ? "Available" : "Unavailable"}`;
      popup.append(name, details);
      marker.bindPopup(popup);
    });

    return () => { if (leafletRef.current) { leafletRef.current.remove(); leafletRef.current = null; } };
  }, [mapData, loading]);

  const centerOnMyLocation = () => {
    navigator.geolocation.getCurrentPosition(pos => {
      if (leafletRef.current) {
        leafletRef.current.setView([pos.coords.latitude, pos.coords.longitude], 13);
      }
    }, () => toast.error("Location access denied"));
  };

  if (loading) return <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0000FF]" /></div>;

  return (
    <div data-testid="map-tab">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4 text-sm">
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-[#0000FF] inline-block"></span> Active Jobs ({mapData?.jobs?.length || 0})</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-[#10B981] inline-block"></span> Crew on Map ({mapData?.crew?.length || 0})</span>
        </div>
        <div className="flex gap-2">
          <button onClick={centerOnMyLocation} className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm hover:bg-slate-50 font-semibold">
            <Map className="w-4 h-4" /> My Location
          </button>
          <button onClick={() => { axios.get(`${API}/admin/map-data`).then(r => setMapData(r.data)); }} className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm hover:bg-slate-50">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>
      <div id="admin-map" className="w-full rounded-xl overflow-hidden border border-slate-200" style={{ height: 500 }} />
    </div>
  );
}

export default MapTab;
