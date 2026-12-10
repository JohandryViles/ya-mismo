"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap, StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Outage } from "@/lib/supabase";
import type { Dict, Theme } from "@/lib/i18n";
import { categoryColor, categoryOf } from "@/lib/categories";
import {
  BUILDINGS_LAYER,
  ESRI_IMAGERY,
  LABEL_LAYERS,
  OFM_DARK,
  OFM_LIGHT,
  buildingsLayer,
  findVectorSource,
  satelliteStyle,
  type MapStyleId,
} from "@/lib/mapStyles";
import Icon from "./Icon";

// El worker se publica en /public/maplibre (ver scripts/copy-maplibre-worker.mjs)
maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker-${maplibregl.getVersion()}.mjs`);

export const MANTA: [number, number] = [-80.722, -0.957]; // [lng, lat]
const INTRO_START: [number, number] = [-62, -14]; // Sudamérica
const CLUSTER_THRESHOLD = 150; // puntos en pantalla
const CLUSTER_BELOW_ZOOM = 10; // vista global / regional: burbujas en vez de pines apilados
const SRC = "ym-outages";
/** Colores para capas de MapLibre (no leen variables CSS). */
const LAYER_COLORS: Record<Theme, { bubble: string; stroke: string; text: string; point: string; buildings: string; buildingsOpacity: number }> = {
  dark: { bubble: "rgba(10,14,20,0.8)", stroke: "#8fc1d1", text: "#e7e9ec", point: "#8fc1d1", buildings: "#5b6b80", buildingsOpacity: 0.7 },
  light: { bubble: "rgba(255,255,255,0.9)", stroke: "#3e7d92", text: "#151a21", point: "#3e7d92", buildings: "#c9ced6", buildingsOpacity: 0.85 },
};

export type MapApi = {
  flyTo(lat: number, lng: number, zoom?: number): void;
  /** Vuela de modo que (lat, lng) quede bajo un punto de la pantalla (el pin de reporte). */
  flyToUnderPoint(lat: number, lng: number, zoom: number, point: { x: number; y: number }): void;
  pointToLatLng(x: number, y: number): { lat: number; lng: number };
  center(): { lat: number; lng: number };
  container(): HTMLElement;
};

type Nav = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

function isLowEnd() {
  const n = navigator as Nav;
  return (n.deviceMemory !== undefined && n.deviceMemory <= 4) || !!n.connection?.saveData;
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Comprueba que los tiles de Esri respondan antes de ofrecer el estilo satélite. */
function probeEsri(): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 4000);
    img.onload = () => (clearTimeout(timer), resolve(true));
    img.onerror = () => (clearTimeout(timer), resolve(false));
    img.src = ESRI_IMAGERY.replace("{z}", "2").replace("{y}", "2").replace("{x}", "1");
  });
}

function styleFor(id: MapStyleId, theme: Theme): StyleSpecification | string {
  if (id === "satellite") return satelliteStyle();
  return theme === "light" ? OFM_LIGHT : OFM_DARK;
}

/** Deja espacio para la barra superior y el panel (lateral en portátil, hoja inferior en móvil). */
function viewPadding() {
  const desktop = window.matchMedia("(min-width: 768px)").matches;
  return desktop ? { top: 90, right: 404, bottom: 20, left: 20 } : { top: 120, right: 10, bottom: 160, left: 10 };
}

function toGeoJSON(list: Outage[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: list.map((o) => ({
      type: "Feature",
      id: o.id,
      geometry: { type: "Point", coordinates: [o.lng, o.lat] },
      properties: { id: o.id },
    })),
  };
}

export function MarkerBadge({ o, selected }: { o: Outage; selected: boolean }) {
  const restored = o.status === "restored";
  const cat = categoryOf(o.service);
  const n = o.confirm_count;
  const size = Math.round(36 + (Math.min(Math.max(n - 1, 0), 9) * 16) / 9); // 36 px (1) → 52 px (10+)
  return (
    <div
      className={`ym-pin${restored ? " ym-restored" : ""}${selected ? " is-selected" : ""}`}
      style={{ "--s": `${size}px`, "--c": categoryColor(o.service, restored) } as CSSProperties}
    >
      {!restored && <span className="ym-ring" />}
      <span className="ym-badge">
        <Icon name={restored ? "restored" : cat.icon} size={Math.round(size * 0.52)} />
      </span>
      {n > 1 && <span className="ym-count">{n}</span>}
      <span className="ym-tip" />
    </div>
  );
}

export default function MapView({
  t,
  theme,
  outages,
  selectedId,
  onSelect,
  onReady,
  renderPopup,
  controls,
}: {
  t: Dict;
  theme: Theme;
  outages: Outage[];
  selectedId: string | null;
  onSelect: (o: Outage | null) => void;
  onReady: (api: MapApi) => void;
  renderPopup: (o: Outage) => ReactNode;
  controls?: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const styleRef = useRef<MapStyleId>("satellite");
  const themeRef = useRef<Theme>(theme);
  const introRef = useRef(false);
  const markersRef = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLElement }>());
  const outagesRef = useRef(outages);
  const onSelectRef = useRef(onSelect);
  const clusterRef = useRef(false);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [popupEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));

  const [loaded, setLoaded] = useState(false);
  const [styleId, setStyleId] = useState<MapStyleId>("satellite");
  const [satelliteOk, setSatelliteOk] = useState(true);
  const [is3d, setIs3d] = useState(true);
  const [clusterMode, setClusterMode] = useState(false);
  const [markerEls, setMarkerEls] = useState<[string, HTMLElement][]>([]);

  useEffect(() => {
    outagesRef.current = outages;
    onSelectRef.current = onSelect;
  });

  // ---------- Inicialización ----------
  useEffect(() => {
    let cancelled = false;
    let map: MLMap | null = null;
    let nav: maplibregl.NavigationControl | null = null;
    const markers = markersRef.current;

    (async () => {
      const low = isLowEnd();
      const reduced = prefersReducedMotion();
      const esriOk = low ? true : await probeEsri();
      if (cancelled || !containerRef.current) return;
      const initial: MapStyleId = low ? "light" : esriOk ? "satellite" : "night";
      styleRef.current = initial;
      setStyleId(initial);
      setSatelliteOk(esriOk);
      const flat = initial === "light";
      setIs3d(!flat);

      const m = new maplibregl.Map({
        container: containerRef.current,
        style: styleFor(initial, themeRef.current),
        center: reduced ? MANTA : INTRO_START,
        zoom: reduced ? 15.2 : 1.6,
        pitch: reduced && !flat ? 60 : 0,
        bearing: reduced && !flat ? -20 : 0,
        maxPitch: 70,
        maxZoom: 19,
        attributionControl: { compact: true },
      });
      map = m;
      mapRef.current = m;

      // Brújula con inclinación, dentro de nuestra columna de controles
      nav = new maplibregl.NavigationControl({ visualizePitch: true, showZoom: true });
      navRef.current?.appendChild(nav.onAdd(m));

      m.on("style.load", () => applyStyleExtras(m));
      m.on("error", (e) => {
        // Si las fuentes de las etiquetas fallan, se omiten las etiquetas
        const msg = String((e as { error?: { message?: string } }).error?.message ?? "");
        if (/fonts|glyph/i.test(msg)) LABEL_LAYERS.forEach((id) => m.getLayer(id) && m.removeLayer(id));
      });

      const cancelIntro = () => {
        if (introRef.current) {
          introRef.current = false;
          m.stop();
        }
      };
      m.on("mousedown", cancelIntro);
      m.on("touchstart", cancelIntro);
      m.on("wheel", cancelIntro);

      // La intro arranca apenas el estilo está listo (no espera a que carguen todos los tiles)
      m.once("style.load", () => {
        setLoaded(true);
        m.setPadding(viewPadding());
        if (!reduced) {
          introRef.current = true;
          m.flyTo({
            center: MANTA,
            zoom: 15.2,
            pitch: flat ? 0 : 60,
            bearing: flat ? 0 : -20,
            duration: low ? 1500 : 4500,
            essential: true,
          });
          m.once("moveend", () => (introRef.current = false));
        }
      });
      m.on("resize", () => m.setPadding(viewPadding()));
      m.on("moveend", () => updateClusterMode(m));

      onReady({
        flyTo(lat, lng, zoom) {
          introRef.current = false;
          m.flyTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), zoom ?? 16), duration: 900, essential: true });
        },
        flyToUnderPoint(lat, lng, zoom, point) {
          introRef.current = false;
          m.flyTo({ center: [lng, lat], zoom, duration: 900, essential: true });
          m.once("moveend", () => {
            const p = m.project([lng, lat]);
            m.panBy([p.x - point.x, p.y - point.y], { duration: 300 });
          });
        },
        pointToLatLng(x, y) {
          const ll = m.unproject([x, y]);
          return { lat: ll.lat, lng: ll.lng };
        },
        center() {
          const c = m.getCenter();
          return { lat: c.lat, lng: c.lng };
        },
        container: () => m.getContainer(),
      });
    })();

    return () => {
      cancelled = true;
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      popupRef.current?.remove();
      nav?.onRemove();
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** En cada style.load: proyección globo, edificios 3D y capas de clustering. */
  function applyStyleExtras(m: MLMap) {
    m.setProjection({ type: "globe" });
    addBuildings(m);
    if (!m.getSource(SRC)) {
      m.addSource(SRC, { type: "geojson", data: toGeoJSON(outagesRef.current), cluster: true, clusterRadius: 48, clusterMaxZoom: 16 });
    }
    const visibility = clusterRef.current ? "visible" : "none";
    const c = LAYER_COLORS[themeRef.current];
    const glyphs = !!m.getStyle().glyphs;
    if (!m.getLayer("ym-clusters")) {
      m.addLayer({
        id: "ym-clusters",
        type: "circle",
        source: SRC,
        filter: ["has", "point_count"],
        layout: { visibility },
        paint: {
          "circle-color": c.bubble,
          "circle-stroke-color": c.stroke,
          "circle-stroke-width": 2,
          "circle-radius": ["step", ["get", "point_count"], 18, 20, 24, 100, 32],
        },
      });
      if (glyphs) {
        m.addLayer({
          id: "ym-cluster-count",
          type: "symbol",
          source: SRC,
          filter: ["has", "point_count"],
          layout: { visibility, "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 13 },
          paint: { "text-color": c.text },
        });
      }
      m.addLayer({
        id: "ym-points",
        type: "circle",
        source: SRC,
        filter: ["!", ["has", "point_count"]],
        layout: { visibility },
        paint: {
          "circle-radius": 7,
          "circle-color": c.point,
          "circle-stroke-color": c.bubble,
          "circle-stroke-width": 2,
        },
      });
    }
  }

  function addBuildings(m: MLMap) {
    if (m.getLayer(BUILDINGS_LAYER)) m.removeLayer(BUILDINGS_LAYER);
    const id = styleRef.current;
    if (id === "light") return;
    const sources = m.getStyle().sources as Record<string, { type: string; url?: string }>;
    const src = findVectorSource(sources);
    if (!src) return;
    const c = LAYER_COLORS[themeRef.current];
    const layer = id === "satellite" ? buildingsLayer(src, "#ffffff", 0.25) : buildingsLayer(src, c.buildings, c.buildingsOpacity);
    const firstSymbol = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
    m.addLayer(layer as maplibregl.AddLayerObject, firstSymbol);
  }

  function updateClusterMode(m: MLMap) {
    const b = m.getBounds();
    const inView = outagesRef.current.reduce((n, o) => (b.contains([o.lng, o.lat]) ? n + 1 : n), 0);
    const next = inView > CLUSTER_THRESHOLD || m.getZoom() < CLUSTER_BELOW_ZOOM;
    if (next !== clusterRef.current) {
      clusterRef.current = next;
      setClusterMode(next);
    }
  }

  // Clicks en el clustering nativo
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded) return;
    const onCluster = async (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      if (!f) return;
      const zoom = await (m.getSource(SRC) as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
      m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
    };
    const onPoint = (e: maplibregl.MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      const o = outagesRef.current.find((x) => x.id === id);
      if (o) onSelectRef.current(o);
    };
    m.on("click", "ym-clusters", onCluster);
    m.on("click", "ym-points", onPoint);
    return () => {
      m.off("click", "ym-clusters", onCluster);
      m.off("click", "ym-points", onPoint);
    };
  }, [loaded]);

  // ---------- Marcadores: se actualizan en el sitio ----------
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded) return;
    const markers = markersRef.current;
    const src = m.getSource(SRC) as GeoJSONSource | undefined;
    src?.setData(toGeoJSON(outages));
    for (const id of ["ym-clusters", "ym-cluster-count", "ym-points"]) {
      if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", clusterMode ? "visible" : "none");
    }

    const wanted = clusterMode ? [] : outages;
    const keep = new Set(wanted.map((o) => o.id));
    let changed = false;
    for (const [id, { marker }] of markers) {
      if (!keep.has(id)) {
        marker.remove();
        markers.delete(id);
        changed = true;
      }
    }
    for (const o of wanted) {
      const existing = markers.get(o.id);
      if (existing) {
        existing.marker.setLngLat([o.lng, o.lat]);
        existing.el.style.zIndex = o.id === selectedId ? "10" : o.status === "active" ? "2" : "1";
        continue;
      }
      const el = document.createElement("div");
      el.className = "ym-marker-host";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const cur = outagesRef.current.find((x) => x.id === o.id);
        if (cur) onSelectRef.current(cur);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([o.lng, o.lat]).addTo(m);
      markers.set(o.id, { marker, el });
      changed = true;
    }
    if (changed) {
      const next = Array.from(markers, ([id, { el }]) => [id, el] as [string, HTMLElement]);
      // Los elementos DOM de los marcadores son el destino de los portals de React
      setMarkerEls(next);
    }
    requestAnimationFrame(() => updateClusterMode(m));
  }, [outages, clusterMode, loaded, selectedId]);

  // ---------- Popup tipo tarjeta ----------
  const selected = selectedId ? outages.find((o) => o.id === selectedId) ?? null : null;
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !loaded || !popupEl) return;
    if (!selected) {
      popupRef.current?.remove();
      return;
    }
    if (!popupRef.current) {
      popupRef.current = new maplibregl.Popup({
        className: "ym-popup",
        closeButton: false,
        maxWidth: "300px",
        offset: 58,
        anchor: "bottom",
      });
      popupRef.current.on("close", () => onSelectRef.current(null));
    }
    popupRef.current.setLngLat([selected.lng, selected.lat]).setDOMContent(popupEl);
    if (!popupRef.current.isOpen()) popupRef.current.addTo(m);
  }, [selected, loaded, popupEl]);

  // ---------- Estilos y vistas ----------
  function changeStyle(next: MapStyleId) {
    const m = mapRef.current;
    if (!m || next === styleRef.current) return;
    const prev = styleRef.current;
    styleRef.current = next;
    setStyleId(next);
    const flat = next === "light";
    setIs3d(!flat);
    if (prev !== "satellite" && next !== "satellite") {
      addBuildings(m); // mismo estilo dark: solo cambian los edificios
    } else {
      m.setStyle(styleFor(next, themeRef.current), { diff: false });
    }
    m.easeTo({ pitch: flat ? 0 : 60, bearing: flat ? 0 : m.getBearing(), duration: 800 });
  }

  // Cambio de tema: el mapa vectorial pasa de dark a positron (el satélite no cambia)
  useEffect(() => {
    const m = mapRef.current;
    if (themeRef.current === theme) return;
    themeRef.current = theme;
    if (!m || !loaded || styleRef.current === "satellite") return;
    m.setStyle(styleFor(styleRef.current, theme), { diff: false });
  }, [theme, loaded]);

  function toggle3d() {
    const m = mapRef.current;
    if (!m) return;
    const next = !is3d;
    setIs3d(next);
    m.easeTo({ pitch: next ? 60 : 0, duration: 700 });
  }

  function globalView() {
    const m = mapRef.current;
    if (!m) return;
    introRef.current = false;
    m.flyTo({ center: [m.getCenter().lng, 0], zoom: 1.8, pitch: 0, bearing: 0, duration: 2500, essential: true });
  }

  const byId = new Map(outages.map((o) => [o.id, o]));
  const styles: { id: MapStyleId; icon: "satellite" | "night" | "sun" | "map2d"; label: string }[] = [
    ...(satelliteOk ? [{ id: "satellite" as const, icon: "satellite" as const, label: t.styleSatellite }] : []),
    { id: "night", icon: theme === "light" ? "sun" : "night", label: theme === "light" ? t.styleVectorLight : t.styleVectorDark },
    { id: "light", icon: "map2d", label: t.styleLight },
  ];

  return (
    <div className="absolute inset-0">
      {/* MapLibre fuerza position: relative en su contenedor: se dimensiona con h-full/w-full */}
      <div ref={containerRef} className="h-full w-full" />
      {!loaded && <div className="ym-skeleton absolute inset-0" aria-hidden />}

      {/* Columna de controles flotantes */}
      <div className="ym-controls absolute z-[5] flex flex-col items-end gap-2">
        {controls}
        <button onClick={globalView} className="ym-glass ym-ctrl" aria-label={t.globalView} title={t.globalView}>
          <Icon name="globe" size={20} className="text-accent" />
          <span className="hidden md:inline">{t.globalView}</span>
        </button>
        <button
          onClick={toggle3d}
          className="ym-glass ym-ctrl"
          aria-label={is3d ? t.view2d : t.view3d}
          title={is3d ? t.view2d : t.view3d}
        >
          <Icon name={is3d ? "map2d" : "cube"} size={20} className="text-accent" />
          <span className="text-xs font-bold">{is3d ? "2D" : "3D"}</span>
        </button>
        <div ref={navRef} className="ym-nav" />
        <div className="ym-glass flex flex-col p-1" role="radiogroup" aria-label={t.mapStyle}>
          {styles.map((s) => (
            <button
              key={s.id}
              role="radio"
              aria-checked={styleId === s.id}
              aria-label={s.label}
              title={s.label}
              onClick={() => changeStyle(s.id)}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                styleId === s.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-tint-2"
              }`}
            >
              <Icon name={s.icon} size={20} />
            </button>
          ))}
        </div>
      </div>

      {markerEls.map(([id, el]) => {
        const o = byId.get(id);
        return o ? createPortal(<MarkerBadge o={o} selected={o.id === selectedId} />, el, id) : null;
      })}
      {popupEl && selected && createPortal(renderPopup(selected), popupEl)}
    </div>
  );
}
