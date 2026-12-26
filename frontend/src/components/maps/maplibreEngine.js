import {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// MapLibre GL JS v5 ships with its worker bundled in the library.
// The separate module-worker setup belongs to the v6 packaging model.
export {
  Map,
  Marker,
  Popup,
  NavigationControl,
  GeolocateControl,
  LngLatBounds,
};
