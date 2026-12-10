import type { StyleSpecification } from "maplibre-gl";

export type MapStyleId = "satellite" | "night" | "light";

export const OFM_DARK = "https://tiles.openfreemap.org/styles/dark";
export const OFM_LIGHT = "https://tiles.openfreemap.org/styles/positron";
export const OFM_PLANET = "https://tiles.openfreemap.org/planet";
export const OFM_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const ESRI_IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

export const BUILDINGS_LAYER = "ym-buildings-3d";
export const LABEL_LAYERS = ["ym-road-labels", "ym-place-labels"];

/** Satélite 3D: imágenes de Esri + edificios y etiquetas vectoriales de OpenFreeMap. */
export function satelliteStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: OFM_GLYPHS,
    sources: {
      esri: {
        type: "raster",
        tiles: [ESRI_IMAGERY],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Esri, Vantor, Earthstar Geographics, and the GIS User Community",
      },
      openmaptiles: {
        type: "vector",
        url: OFM_PLANET,
        attribution:
          '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors',
      },
    },
    layers: [
      { id: "esri-imagery", type: "raster", source: "esri" },
      {
        id: "ym-road-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "transportation_name",
        minzoom: 14,
        layout: {
          "symbol-placement": "line",
          "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
        },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.85)", "text-halo-width": 1.6 },
      },
      {
        id: "ym-place-labels",
        type: "symbol",
        source: "openmaptiles",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood", "quarter"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:es"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["match", ["get", "class"], ["city", "town"], 16, 13],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.08,
        },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.9)", "text-halo-width": 1.8 },
      },
    ],
  };
}

/** Id de la fuente vectorial de OpenFreeMap en el estilo cargado (se revisa, no se asume). */
export function findVectorSource(sources: Record<string, { type: string; url?: string }>) {
  const entries = Object.entries(sources);
  const ofm = entries.find(([, s]) => s.type === "vector" && s.url?.includes("openfreemap.org"));
  return (ofm ?? entries.find(([, s]) => s.type === "vector"))?.[0] ?? null;
}

export function buildingsLayer(source: string, color: string, opacity: number) {
  return {
    id: BUILDINGS_LAYER,
    type: "fill-extrusion" as const,
    source,
    "source-layer": "building",
    minzoom: 15,
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-opacity": opacity,
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
    },
  };
}
