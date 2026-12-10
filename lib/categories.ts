import type { IconName } from "@/components/Icon";

export type Group = "services" | "roads" | "hazards";
/** "outage": un servicio que se cae y vuelve. "incident": algo que pasa y se resuelve. */
export type Kind = "outage" | "incident";

export const CATEGORY_IDS = [
  "water", "power", "internet",
  "crash", "injury", "road", "blocked", "tree",
  "flood", "landslide", "quake", "cables", "fire",
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const GROUPS: Group[] = ["services", "roads", "hazards"];

export const CATEGORIES: Record<CategoryId, { group: Group; kind: Kind; icon: IconName }> = {
  water: { group: "services", kind: "outage", icon: "water" },
  power: { group: "services", kind: "outage", icon: "power" },
  internet: { group: "services", kind: "outage", icon: "internet" },
  crash: { group: "roads", kind: "incident", icon: "crash" },
  injury: { group: "roads", kind: "incident", icon: "injury" },
  road: { group: "roads", kind: "incident", icon: "road" },
  blocked: { group: "roads", kind: "incident", icon: "blocked" },
  tree: { group: "roads", kind: "incident", icon: "tree" },
  flood: { group: "hazards", kind: "incident", icon: "flood" },
  landslide: { group: "hazards", kind: "incident", icon: "landslide" },
  quake: { group: "hazards", kind: "incident", icon: "quake" },
  cables: { group: "hazards", kind: "incident", icon: "cables" },
  fire: { group: "hazards", kind: "incident", icon: "fire" },
};

export function isCategory(id: string): id is CategoryId {
  return id in CATEGORIES;
}

/** Categoría conocida, o un incidente genérico si la base trae una que esta versión no conoce. */
export function categoryOf(id: string) {
  return isCategory(id)
    ? { id, ...CATEGORIES[id] }
    : { id: "other" as const, group: "hazards" as Group, kind: "incident" as Kind, icon: "warning" as IconName };
}

/** Color (variable CSS que cambia con el tema claro/oscuro). */
export function categoryColor(id: string, restored = false) {
  if (restored) return "var(--cat-restored)";
  return isCategory(id) ? `var(--cat-${id})` : "var(--cat-other)";
}
