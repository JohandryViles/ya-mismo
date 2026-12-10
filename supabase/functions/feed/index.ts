// Ya Mismo · feed público de datos abiertos.
// GET /functions/v1/feed?bbox=minLng,minLat,maxLng,maxLat[&service=<categoría>]
// Devuelve los cortes activos (opcionalmente dentro de un bbox) en JSON, sin clave.

const SERVICES = new Set([
  "water", "power", "internet", "crash", "injury", "road", "blocked", "tree",
  "flood", "landslide", "quake", "cables", "fire",
]);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
};

function publicKey(): string {
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (anon) return anon;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    return keys.default ?? Object.values(keys)[0] ?? "";
  } catch {
    return "";
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=30" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "GET") return json({ error: "Use GET" }, 405);

  const url = new URL(req.url);
  const params = new URLSearchParams({
    select: "id,service,lat,lng,place_label,city,confirm_count,created_at,is_demo",
    status: "eq.active",
    order: "created_at.desc",
    limit: "1000",
  });

  const bboxRaw = url.searchParams.get("bbox");
  let bbox: number[] | null = null;
  if (bboxRaw) {
    bbox = bboxRaw.split(",").map(Number);
    const [minLng, minLat, maxLng, maxLat] = bbox;
    if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n)) || minLng > maxLng || minLat > maxLat) {
      return json({ error: "bbox debe ser minLng,minLat,maxLng,maxLat" }, 400);
    }
    params.append("lng", `gte.${minLng}`);
    params.append("lng", `lte.${maxLng}`);
    params.append("lat", `gte.${minLat}`);
    params.append("lat", `lte.${maxLat}`);
  }
  const service = url.searchParams.get("service");
  if (service) {
    if (!SERVICES.has(service)) return json({ error: `service debe ser uno de: ${[...SERVICES].join(", ")}` }, 400);
    params.set("service", `eq.${service}`);
  }
  if (url.searchParams.get("include_demo") === "false") params.set("is_demo", "eq.false");

  const key = publicKey();
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/outages?${params}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) return json({ error: "No se pudo leer la base de datos" }, 502);
  const rows: Array<Record<string, unknown> & { created_at: string }> = await res.json();

  const now = Date.now();
  return json({
    source: "Ya Mismo · https://ya-mismo.vercel.app",
    notice: "Crowd-sourced, unverified reports. is_demo=true rows are sample data.",
    generated_at: new Date(now).toISOString(),
    bbox,
    count: rows.length,
    outages: rows.map((r) => ({
      ...r,
      minutes_out: Math.floor((now - new Date(r.created_at).getTime()) / 60000),
    })),
  });
});
