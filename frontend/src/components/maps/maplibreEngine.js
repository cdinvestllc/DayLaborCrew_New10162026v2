import {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

// Required for reliable MapLibre worker loading in the Vite development and production builds.
setWorkerUrl(workerUrl);

export {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
};
