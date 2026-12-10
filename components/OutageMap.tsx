"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useState } from "react";
import { MapContainer, Marker, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import type { Outage } from "@/lib/supabase";
import { groupByCell } from "@/lib/cells";
import { iconSvg } from "@/lib/icons";

export const MANTA: [number, number] = [-0.957, -80.722];
/** Por debajo de este zoom, los reportes cercanos se agrupan por celda. */
const CLUSTER_BELOW_ZOOM = 15;

function iconFor(o: Outage) {
  const restored = o.status === "restored";
  const size = restored ? 26 : Math.min(30 + (o.confirm_count - 1) * 3, 58);
  const glyph = iconSvg(restored ? "check" : o.service === "water" ? "water" : "power", Math.round(size * 0.55), 2.2);
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="ym-marker ym-${o.service} ${restored ? "ym-restored" : ""}" style="width:${size}px;height:${size}px"><span class="ym-halo"></span><span class="ym-core">${glyph}</span></div>`,
  });
}

function clusterIcon(items: Outage[]) {
  const water = items.filter((o) => o.service === "water").length;
  const power = items.length - water;
  const size = Math.min(40 + items.length * 3, 64);
  const kind = water && power ? "mixed" : water ? "water" : "power";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div class="ym-marker ym-cluster ym-${kind}" style="width:${size}px;height:${size}px"><span class="ym-halo"></span><span class="ym-core">${items.length}</span></div>`,
  });
}

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  useMapEvents({ zoomend: (e) => onZoom(e.target.getZoom()) });
  return null;
}

export default function OutageMap({
  outages,
  onReady,
  onSelect,
  unnamed,
  zoneLabel,
}: {
  outages: Outage[];
  onReady: (map: LeafletMap) => void;
  onSelect: (o: Outage) => void;
  unnamed: string;
  zoneLabel: (n: number) => string;
}) {
  const [zoom, setZoom] = useState(14);
  const [map, setMap] = useState<LeafletMap | null>(null);

  const singles: Outage[] = [];
  const clusters: Outage[][] = [];
  if (zoom < CLUSTER_BELOW_ZOOM) {
    for (const g of groupByCell(outages.filter((o) => o.status === "active")).values()) {
      if (g.length > 1) clusters.push(g);
      else singles.push(...g);
    }
    singles.push(...outages.filter((o) => o.status !== "active"));
  } else {
    singles.push(...outages);
  }

  return (
    <MapContainer
      center={MANTA}
      zoom={14}
      zoomControl={false}
      ref={(m) => {
        if (m && m !== map) {
          setMap(m);
          onReady(m);
        }
      }}
      className="h-full w-full"
    >
      <ZoomWatcher onZoom={setZoom} />
      {/* CARTO ahora exige API key; Esri Dark Gray es oscuro y no la necesita. */}
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        attribution='Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxNativeZoom={16}
        maxZoom={19}
      />
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
        maxNativeZoom={16}
        maxZoom={19}
      />
      {clusters.map((g) => {
        const lat = g.reduce((s, o) => s + o.lat, 0) / g.length;
        const lng = g.reduce((s, o) => s + o.lng, 0) / g.length;
        return (
          <Marker
            key={`c-${g[0].id}`}
            position={[lat, lng]}
            icon={clusterIcon(g)}
            zIndexOffset={2000}
            eventHandlers={{ click: () => map?.flyTo([lat, lng], CLUSTER_BELOW_ZOOM + 1, { duration: 0.8 }) }}
          >
            <Tooltip direction="top" offset={[0, -18]}>
              {zoneLabel(g.length)}
            </Tooltip>
          </Marker>
        );
      })}
      {singles.map((o) => (
        <Marker
          key={o.id}
          position={[o.lat, o.lng]}
          icon={iconFor(o)}
          zIndexOffset={o.status === "active" ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(o) }}
        >
          <Tooltip direction="top" offset={[0, -14]}>
            {o.place_label || unnamed}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
