"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import { Toaster, toast } from "sonner";
import { ensureSession, supabase, type Outage } from "@/lib/supabase";
import { formatDuration } from "@/lib/time";

const OutageMap = dynamic(() => import("./OutageMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-sm text-slate-400">
      Cargando mapa…
    </div>
  ),
});

type Service = "water" | "power";
const SERVICE_ICON: Record<Service, string> = { water: "💧", power: "⚡" };
const SERVICE_WORD: Record<Service, string> = { water: "agua", power: "luz" };

function sortOutages(list: Outage[]) {
  return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function errorMessage(err: unknown) {
  const e = err as { code?: string; message?: string };
  if (e?.code === "23505") return "Ya lo registraste";
  if (e?.message?.includes("Demasiados reportes")) return e.message;
  if (e?.message?.toLowerCase().includes("anonymous")) return "No se pudo iniciar sesión anónima. Intenta de nuevo.";
  return e?.message || "Algo salió mal. Intenta de nuevo.";
}

export default function YaMismoApp() {
  const [outages, setOutages] = useState<Outage[]>([]);
  const [loading, setLoading] = useState(true);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placeLabel, setPlaceLabel] = useState("");
  const [note, setNote] = useState("");
  const [now, setNow] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const touchY = useRef<number | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);

  // Punto (en píxeles del mapa) donde está la punta del pin de reporte
  const pinPoint = useCallback(() => {
    if (!map || !pinRef.current) return null;
    const m = map.getContainer().getBoundingClientRect();
    const r = pinRef.current.getBoundingClientRect();
    return { x: r.left - m.left, y: r.top - m.top };
  }, [map]);

  // Carga inicial: activos + resueltos de las últimas 24 h
  useEffect(() => {
    const since = new Date(new Date().getTime() - 24 * 3600 * 1000).toISOString();
    supabase
      .from("outages")
      .select("*")
      .or(`status.eq.active,restored_at.gte.${since}`)
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (error) toast.error("No se pudieron cargar los reportes");
        setOutages(data ?? []);
        setLoading(false);
      });
  }, []);

  // Tiempo real
  useEffect(() => {
    const channel = supabase
      .channel("outages-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "outages" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const o = payload.new as Outage;
            setOutages((prev) =>
              prev.some((p) => p.id === o.id) ? prev : sortOutages([o, ...prev]),
            );
            toast(
              `Nuevo corte de ${SERVICE_WORD[o.service as Service]} en ${o.place_label || "una zona sin nombre"}`,
              { icon: SERVICE_ICON[o.service as Service] },
            );
          } else if (payload.eventType === "UPDATE") {
            const o = payload.new as Outage;
            setOutages((prev) => {
              const old = prev.find((p) => p.id === o.id);
              if (old && old.status === "active" && o.status === "restored") {
                toast.success(
                  `Volvió ${SERVICE_WORD[o.service as Service] === "agua" ? "el agua" : "la luz"} en ${o.place_label || "una zona"}`,
                );
              }
              return old ? prev.map((p) => (p.id === o.id ? o : p)) : sortOutages([o, ...prev]);
            });
          } else if (payload.eventType === "DELETE") {
            const id = (payload.old as Partial<Outage>).id;
            setOutages((prev) => prev.filter((p) => p.id !== id));
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Reloj para los "desde hace"
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);

  const active = useMemo(() => outages.filter((o) => o.status === "active"), [outages]);
  const waterCount = active.filter((o) => o.service === "water").length;
  const powerCount = active.filter((o) => o.service === "power").length;

  const flyTo = useCallback(
    (o: Outage) => {
      setSelectedId(o.id);
      map?.flyTo([o.lat, o.lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
    },
    [map],
  );

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error("Tu navegador no permite geolocalización");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!map) return;
        const target: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        const pin = reporting ? pinPoint() : null;
        if (!pin) return map.flyTo(target, 16, { duration: 0.8 });
        // Deja la ubicación justo bajo el pin, aunque no esté en el centro
        const size = map.getSize();
        const pt = map.project(target, 16).subtract([pin.x - size.x / 2, pin.y - size.y / 2]);
        map.flyTo(map.unproject(pt, 16), 16, { duration: 0.8 });
      },
      () => toast.error("No pudimos obtener tu ubicación"),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [map, reporting, pinPoint]);

  async function vote(o: Outage, kind: "confirm" | "restored") {
    try {
      await ensureSession();
      const { error } = await supabase.from("outage_votes").insert({ outage_id: o.id, kind });
      if (error) throw error;
      toast.success(kind === "confirm" ? "Gracias por confirmar" : "Anotado: ya volvió");
    } catch (err) {
      const msg = errorMessage(err);
      if (msg === "Ya lo registraste") toast.info(msg);
      else toast.error(msg);
    }
  }

  async function report(service: Service) {
    if (!map || busy) return;
    setBusy(true);
    try {
      await ensureSession();
      const pin = pinPoint();
      const c = pin ? map.containerPointToLatLng([pin.x, pin.y]) : map.getCenter();
      const { data, error } = await supabase
        .from("outages")
        .insert({
          service,
          lat: c.lat,
          lng: c.lng,
          place_label: placeLabel.trim() || null,
          note: note.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;
      setOutages((prev) => (prev.some((p) => p.id === data.id) ? prev : sortOutages([data, ...prev])));
      toast.success(`Reportado: sin ${SERVICE_WORD[service]}. Gracias, vecino.`);
      setReporting(false);
      setPlaceLabel("");
      setNote("");
      setSelectedId(data.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      <Toaster theme="dark" position="top-center" richColors closeButton />

      {/* Barra superior */}
      <header className="z-[1100] border-b border-white/10 bg-[#0b1020]/95 px-4 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-lg font-extrabold tracking-tight">
            Ya <span className="text-sky-400">Mis</span><span className="text-amber-400">mo</span>
          </h1>
          <span className="hidden text-sm text-slate-400 sm:inline">¿Cuándo vuelve de verdad?</span>
          <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">
            <span className="ym-live-dot inline-block h-2 w-2 rounded-full bg-red-500" /> EN VIVO
          </span>
          <span className="ml-auto text-sm font-medium tabular-nums">
            💧 {waterCount} sin agua · ⚡ {powerCount} sin luz
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">
          <span className="sm:hidden">¿Cuándo vuelve de verdad? · </span>
          Desde Manta 🇪🇨 para cualquier ciudad donde &apos;ya mismo&apos; no es una hora.
        </p>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* Mapa */}
        <main className="relative min-w-0 flex-1">
          <OutageMap outages={outages} onReady={setMap} onSelect={flyTo} />

          <button
            onClick={locateMe}
            className="absolute right-3 top-3 z-[1000] rounded-full bg-[#111831]/95 px-3 py-2 text-sm font-medium shadow-lg ring-1 ring-white/10 hover:bg-[#1a2445]"
          >
            📍 Mi zona
          </button>

          {reporting && (
            <div className="pointer-events-none absolute inset-0 z-[1000]">
              <div ref={pinRef} className="absolute left-1/2 top-[28%] h-0 w-0 md:top-1/2">
                <div className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center">
                  <span className="mb-1 whitespace-nowrap rounded-md bg-black/75 px-2 py-0.5 text-[11px]">
                    Mueve el mapa hasta tu calle
                  </span>
                  <span className="text-4xl leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">📍</span>
                </div>
              </div>
            </div>
          )}

          {!reporting && (
            <button
              onClick={() => {
                setReporting(true);
                setExpanded(true);
              }}
              className="absolute bottom-[170px] left-1/2 z-[1000] -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-r from-sky-500 to-amber-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-xl md:bottom-6"
            >
              ¿Te dijeron &apos;ya mismo&apos;? Repórtalo
            </button>
          )}
        </main>

        {/* Panel: hoja inferior (móvil) / lateral (portátil) */}
        <aside
          data-expanded={expanded || reporting}
          className={`ym-sheet fixed inset-x-0 bottom-0 z-[1050] flex flex-col ${reporting ? "max-h-[62dvh]" : "h-[70dvh]"} rounded-t-2xl border-t border-white/10 bg-[#111831] shadow-2xl md:static md:h-auto md:max-h-none md:w-[380px] md:rounded-none md:border-l md:border-t-0`}
        >
          <button
            aria-label={expanded ? "Contraer lista" : "Expandir lista"}
            onClick={() => setExpanded((v) => !v)}
            onTouchStart={(e) => (touchY.current = e.touches[0].clientY)}
            onTouchEnd={(e) => {
              if (touchY.current == null) return;
              const dy = e.changedTouches[0].clientY - touchY.current;
              if (dy < -30) setExpanded(true);
              if (dy > 30) {
                setExpanded(false);
                setReporting(false);
              }
              touchY.current = null;
            }}
            className="flex w-full justify-center py-2 md:hidden"
          >
            <span className="h-1.5 w-10 rounded-full bg-white/25" />
          </button>

          {reporting ? (
            <ReportForm
              busy={busy}
              placeLabel={placeLabel}
              note={note}
              setPlaceLabel={setPlaceLabel}
              setNote={setNote}
              onReport={report}
              onLocate={locateMe}
              onCancel={() => setReporting(false)}
            />
          ) : (
            <>
              <div className="flex items-baseline justify-between px-4 pb-2 md:pt-4">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">
                  Cortes activos
                </h2>
                <span className="text-xs text-slate-500">{active.length} en el mapa</span>
              </div>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-6">
                {loading && <li className="px-1 text-sm text-slate-400">Cargando…</li>}
                {!loading && active.length === 0 && (
                  <li className="px-1 text-sm text-slate-400">
                    Sin cortes reportados. ¿Te dijeron &apos;ya mismo&apos;? Sé el primero.
                  </li>
                )}
                {active.map((o) => (
                  <OutageItem
                    key={o.id}
                    o={o}
                    now={now}
                    selected={selectedId === o.id}
                    onSelect={() => {
                      flyTo(o);
                      setExpanded(false);
                    }}
                    onVote={(k) => vote(o, k)}
                  />
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function OutageItem({
  o,
  now,
  selected,
  onSelect,
  onVote,
}: {
  o: Outage;
  now: number;
  selected: boolean;
  onSelect: () => void;
  onVote: (kind: "confirm" | "restored") => void;
}) {
  const service = o.service as Service;
  const restored = o.status === "restored";
  const since = new Date(o.created_at).getTime();
  const timeText = restored
    ? `Volvió tras ${formatDuration(new Date(o.restored_at ?? now).getTime() - since)}`
    : `Sin ${SERVICE_WORD[service]} desde hace ${formatDuration(now - since)}`;

  return (
    <li
      onClick={onSelect}
      className={`cursor-pointer rounded-xl border p-3 transition ${
        selected ? "border-sky-400/60 bg-white/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg ${
            restored ? "bg-green-700/60" : service === "water" ? "bg-sky-700/60" : "bg-amber-700/60"
          }`}
        >
          {SERVICE_ICON[service]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold">{o.place_label || "Zona sin nombre"}</p>
            {o.is_demo && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-400">
                Ejemplo
              </span>
            )}
          </div>
          <p className={`text-sm ${restored ? "text-green-400" : service === "water" ? "text-sky-300" : "text-amber-300"}`}>
            {timeText}
          </p>
          {o.note && <p className="mt-1 text-sm text-slate-400">“{o.note}”</p>}
          <p className="mt-1 text-xs text-slate-500">👥 {o.confirm_count} confirman</p>
        </div>
      </div>
      {!restored && (
        <div className="mt-2 flex gap-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onVote("confirm");
            }}
            className="flex-1 rounded-lg bg-white/10 px-2 py-1.5 text-sm font-medium hover:bg-white/20"
          >
            A mí también
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onVote("restored");
            }}
            className="flex-1 rounded-lg bg-green-600/25 px-2 py-1.5 text-sm font-medium text-green-300 hover:bg-green-600/40"
          >
            Ya volvió
          </button>
        </div>
      )}
    </li>
  );
}

function ReportForm({
  busy,
  placeLabel,
  note,
  setPlaceLabel,
  setNote,
  onReport,
  onLocate,
  onCancel,
}: {
  busy: boolean;
  placeLabel: string;
  note: string;
  setPlaceLabel: (v: string) => void;
  setNote: (v: string) => void;
  onReport: (s: Service) => void;
  onLocate: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 md:pt-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold">¿Qué se fue?</h2>
        <button onClick={onCancel} className="text-sm text-slate-400 hover:text-white">
          Cancelar
        </button>
      </div>
      <p className="text-xs text-slate-400">
        El reporte se ubica en el pin 📍 del centro del mapa.{" "}
        <button onClick={onLocate} className="font-medium text-sky-400 underline">
          Usar mi ubicación
        </button>
      </p>
      <input
        value={placeLabel}
        onChange={(e) => setPlaceLabel(e.target.value)}
        maxLength={80}
        placeholder="Barrio o zona (opcional)"
        className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-400"
      />
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={280}
        rows={2}
        placeholder="Nota (opcional): ¿desde cuándo? ¿qué te dijeron?"
        className="resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-sky-400"
      />
      <div className="grid grid-cols-2 gap-3">
        <button
          disabled={busy}
          onClick={() => onReport("water")}
          className="rounded-2xl bg-sky-600 py-5 text-lg font-bold text-white shadow-lg hover:bg-sky-500 disabled:opacity-50"
        >
          💧 Agua
        </button>
        <button
          disabled={busy}
          onClick={() => onReport("power")}
          className="rounded-2xl bg-amber-500 py-5 text-lg font-bold text-slate-950 shadow-lg hover:bg-amber-400 disabled:opacity-50"
        >
          ⚡ Luz
        </button>
      </div>
      <p className="text-[11px] text-slate-500">Sin registro. Toca Agua o Luz y listo.</p>
    </div>
  );
}
