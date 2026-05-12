"use client";
import { MapContainer, TileLayer, Polyline, Marker, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import L from "leaflet";

// ─── Fix default marker icons ─────────────────────────────────────────────────
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon-2x.png",
  iconUrl:       "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png",
  shadowUrl:     "https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png",
});

// ─── Types ────────────────────────────────────────────────────────────────────
type LatLng = [number, number];

interface Props {
  gpsPath:     LatLng[];
  coordPoint:  LatLng | null;
  placePoint:  LatLng | null;
  tileMode:    "osm" | "satellite";
  onMapReady?: (map: L.Map) => void;
}

// ─── Tile URLs ────────────────────────────────────────────────────────────────
const TILES = {
  osm:       "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  satellite: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
};

const ATTRIBUTION = {
  osm:       "© OpenStreetMap contributors",
  satellite: "Tiles © Esri",
};

// ─── Inner component: handles camera + exposes map instance ──────────────────
function MapController({ gpsPath, coordPoint, placePoint, onMapReady }: Omit<Props, "tileMode">) {
  const map = useMap();

  // expose map instance to parent (for zoom controls)
  useEffect(() => { onMapReady?.(map); }, [map, onMapReady]);

  useEffect(() => {
    if (gpsPath.length > 0)
      map.fitBounds(L.latLngBounds(gpsPath), { padding: [60, 60] });
  }, [gpsPath, map]);

  useEffect(() => { if (coordPoint) map.setView(coordPoint, 15); }, [coordPoint, map]);
  useEffect(() => { if (placePoint) map.setView(placePoint, 15); }, [placePoint, map]);

  return null;
}

// ─── Map component ────────────────────────────────────────────────────────────
export default function MapComponent({ gpsPath, coordPoint, placePoint, tileMode, onMapReady }: Props) {
  return (
    <MapContainer
      center={[26.8206, 30.8025]}
      zoom={6}
      style={{ height: "100vh", width: "100%" }}
      zoomControl={false}
    >
      <TileLayer
        key={tileMode}
        url={TILES[tileMode]}
        attribution={ATTRIBUTION[tileMode]}
      />

      <MapController
        gpsPath={gpsPath}
        coordPoint={coordPoint}
        placePoint={placePoint}
        onMapReady={onMapReady}
      />

      {/* GPS route: start marker + polyline + end marker */}
      {gpsPath.length > 0 && (
        <>
          <Polyline positions={gpsPath} color="#4285F4" weight={4} opacity={0.9} />
          <Marker position={gpsPath[0]} />
          <Marker position={gpsPath[gpsPath.length - 1]} />
        </>
      )}

      {coordPoint && <Marker position={coordPoint} />}
      {placePoint && <Marker position={placePoint} />}
    </MapContainer>
  );
}
