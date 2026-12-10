import type { Outage } from "./supabase";

/** Celda de ~500 m: lat/lng redondeados a 0.005 grados. */
export const CELL = 0.005;
export function cellKey(o: Pick<Outage, "lat" | "lng">) {
  return `${Math.round(o.lat / CELL)}:${Math.round(o.lng / CELL)}`;
}

export function groupByCell(list: Outage[]) {
  const groups = new Map<string, Outage[]>();
  for (const o of list) {
    const k = cellKey(o);
    const g = groups.get(k);
    if (g) g.push(o);
    else groups.set(k, [o]);
  }
  return groups;
}
