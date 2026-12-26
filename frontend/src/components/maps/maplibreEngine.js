import {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// This project is pinned to MapLibre GL JS v5.3.x. Keep the v5 worker
// implementation bundled with the library; the separate .mjs worker entry
// and setWorkerUrl Vite setup are for the v6 packaging model.
export {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
};
