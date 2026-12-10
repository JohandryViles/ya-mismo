"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import type { Outage } from "@/lib/supabase";

export const MANTA: [number, number] = [-0.957, -80.722];

function iconFor(o: Outage) {
  const restored = o.status === "restored";
  const size = restored ? 26 : Math.min(30 + (o.confirm_count - 1) * 3, 58);
  const emoji = o.service === "water" ? "💧" : "⚡";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="ym-marker ym-${o.service} ${restored ? "ym-restored" : ""}" style="width:${size}px;height:${size}px;--fs:${Math.round(size * 0.5)}px"><span class="ym-halo"></span><span class="ym-core">${emoji}</span></div>`,
  });
}

export default function OutageMap({
  outages,
  onReady,
  onSelect,
}: {
  outages: Outage[];
  onReady: (map: LeafletMap) => void;
  onSelect: (o: Outage) => void;
}) {
  return (
    <MapContainer
      center={MANTA}
      zoom={14}
      zoomControl={false}
      ref={(m) => {
        if (m) onReady(m);
      }}
      className="h-full w-full"
    >
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        subdomains="abcd"
        maxZoom={20}
      />
      {outages.map((o) => (
        <Marker
          key={o.id}
          position={[o.lat, o.lng]}
          icon={iconFor(o)}
          zIndexOffset={o.status === "active" ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(o) }}
        >
          <Tooltip direction="top" offset={[0, -14]}>
            {o.place_label || "Zona sin nombre"}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
