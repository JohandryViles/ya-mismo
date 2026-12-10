"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Toaster, toast } from "sonner";
import { ensureSession, supabase, OUTAGE_COLUMNS, type Outage } from "@/lib/supabase";
import type { MapApi } from "./MapView";
import { formatDuration } from "@/lib/time";
import { DICT, detectLang, type Dict, type Lang } from "@/lib/i18n";
import { groupByCell, cellKey } from "@/lib/cells";
import Icon from "./Icon";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="ym-skeleton absolute inset-0" aria-hidden />,
});

type Service = "water" | "power";
type Filter = "all" | Service;
const DAY_MS = 24 * 3600 * 1000;
const BUCKET = "outage-photos";

function sortOutages(list: Outage[]) {
  return [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function upsert(list: Outage[], o: Outage) {
  return list.some((p) => p.id === o.id)
    ? list.map((p) => (p.id === o.id ? o : p))
    : sortOutages([o, ...list]);
}

function errorMessage(err: unknown, t: Dict) {
  const e = err as { code?: string; message?: string };
  if (e?.code === "23505") return t.alreadyVoted;
  if (e?.message?.includes("Demasiados reportes")) return t.tooMany;
  if (e?.message?.toLowerCase().includes("anonymous")) return t.anonFail;
  return e?.message || t.genericError;
}

const noopSubscribe = () => () => {};

export function photoUrl(path: string) {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Reduce la foto a JPEG de máx. 1280 px para que suba rápido desde el celular. */
async function toJpeg(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.82),
  );
}

export default function YaMismoApp() {
  // Idioma: el elegido, el guardado o el del navegador (en el servidor, español)
  const detected = useSyncExternalStore(noopSubscribe, detectLang, () => "es" as Lang);
  const [chosenLang, setLang] = useState<Lang | null>(null);
  const lang = chosenLang ?? detected;
  const t = DICT[lang];
  const [outages, setOutages] = useState<Outage[]>([]);
  const [loading, setLoading] = useState(true);
  const [api, setApi] = useState<MapApi | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placeLabel, setPlaceLabel] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [now, setNow] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [showResolved, setShowResolved] = useState(false);
  const touchY = useRef<number | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
    document.documentElement.lang = lang;
  }, [t, lang]);

  // Sesión existente (sin crear una nueva al cargar)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setUserId(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  // Punto (en píxeles del mapa) donde está la punta del pin de reporte
  const pinPoint = useCallback(() => {
    if (!api || !pinRef.current) return null;
    const m = api.container().getBoundingClientRect();
    const r = pinRef.current.getBoundingClientRect();
    return { x: r.left - m.left, y: r.top - m.top };
  }, [api]);

  // Carga inicial: activos + resueltos de las últimas 24 h
  useEffect(() => {
    const since = new Date(new Date().getTime() - DAY_MS).toISOString();
    supabase
      .from("outages")
      .select(OUTAGE_COLUMNS)
      .or(`status.eq.active,restored_at.gte.${since}`)
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (error) toast.error(tRef.current.loadError);
        setOutages(data ?? []);
        setLoading(false);
      });
  }, []);

  // Tiempo real: los eventos se juntan y se aplican en un solo requestAnimationFrame
  useEffect(() => {
    type Change = { eventType: string; new: unknown; old: unknown };
    let queue: Change[] = [];
    let frame = 0;
    const flush = () => {
      frame = 0;
      const batch = queue;
      queue = [];
      const tt = tRef.current;
      setOutages((prev) => {
        let list = prev;
        for (const c of batch) {
          if (c.eventType === "DELETE") {
            const id = (c.old as Partial<Outage>).id;
            list = list.filter((p) => p.id !== id);
            continue;
          }
          const o = c.new as Outage;
          const old = list.find((p) => p.id === o.id);
          if (c.eventType === "INSERT" && !old) {
            toast(tt.toastNew(o.service as Service, o.place_label || tt.someZone), {
              icon: <Icon name={o.service as Service} className={o.service === "water" ? "text-cyan-300" : "text-amber-300"} />,
            });
          } else if (c.eventType === "UPDATE" && old?.status === "active" && o.status === "restored") {
            toast.success(tt.toastBack(o.service as Service, o.place_label || tt.someZone));
          }
          list = upsert(list, o);
        }
        return list;
      });
    };
    const channel = supabase
      .channel("outages-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "outages" }, (payload) => {
        queue.push(payload as Change);
        if (!frame) frame = requestAnimationFrame(flush);
      })
      .subscribe();
    return () => {
      cancelAnimationFrame(frame);
      supabase.removeChannel(channel);
    };
  }, []);

  // Reloj para los "desde hace"
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  const active = useMemo(() => outages.filter((o) => o.status === "active"), [outages]);
  const waterCount = active.filter((o) => o.service === "water").length;
  const powerCount = active.filter((o) => o.service === "power").length;

  const visible = useMemo(
    () =>
      outages.filter(
        (o) =>
          (filter === "all" || o.service === filter) &&
          (o.status === "active" ||
            (showResolved && o.restored_at && now - new Date(o.restored_at).getTime() < DAY_MS)),
      ),
    [outages, filter, showResolved, now],
  );
  const cellCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const [k, g] of groupByCell(visible.filter((o) => o.status === "active"))) counts.set(k, g.length);
    return counts;
  }, [visible]);

  const flyTo = useCallback(
    (o: Outage) => {
      setSelectedId(o.id);
      api?.flyTo(o.lat, o.lng, 16);
    },
    [api],
  );

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error(t.noGeo);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!api) return;
        const { latitude, longitude } = pos.coords;
        const pin = reporting ? pinPoint() : null;
        // En modo reporte, la ubicación queda justo bajo el pin
        if (pin) api.flyToUnderPoint(latitude, longitude, 16, pin);
        else api.flyTo(latitude, longitude, 16);
      },
      () => toast.error(t.geoFail),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }, [api, reporting, pinPoint, t]);

  async function vote(o: Outage, kind: "confirm" | "restored") {
    try {
      await ensureSession();
      const { error } = await supabase.from("outage_votes").insert({ outage_id: o.id, kind });
      if (error) throw error;
      toast.success(kind === "confirm" ? t.thanksConfirm : t.notedBack);
    } catch (err) {
      const msg = errorMessage(err, t);
      if (msg === t.alreadyVoted) toast.info(msg);
      else toast.error(msg);
    }
  }

  async function report(service: Service) {
    if (!api || busy) return;
    setBusy(true);
    try {
      const session = await ensureSession();
      const pin = pinPoint();
      const c = pin ? api.pointToLatLng(pin.x, pin.y) : api.center();
      let photo_path: string | null = null;
      if (photo) {
        const id = toast.loading(t.uploadingPhoto);
        try {
          const path = `${session.user.id}/${crypto.randomUUID()}.jpg`;
          const { error } = await supabase.storage
            .from(BUCKET)
            .upload(path, await toJpeg(photo), { contentType: "image/jpeg" });
          if (error) throw error;
          photo_path = path;
        } finally {
          toast.dismiss(id);
        }
      }
      const { data, error } = await supabase
        .from("outages")
        .insert({
          service,
          lat: c.lat,
          lng: c.lng,
          place_label: placeLabel.trim() || null,
          note: note.trim() || null,
          photo_path,
        })
        .select()
        .single();
      if (error) throw error;
      setOutages((prev) => upsert(prev, data));
      toast.success(t.reported(service));
      setReporting(false);
      setPlaceLabel("");
      setNote("");
      setPhoto(null);
      setSelectedId(data.id);
      setFilter((f) => (f === "all" || f === service ? f : "all"));
    } catch (err) {
      toast.error(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function updateOwn(o: Outage, patch: { status?: string; note?: string | null; place_label?: string | null }, msg: string) {
    const { data, error } = await supabase.from("outages").update(patch).eq("id", o.id).select().single();
    if (error) return toast.error(errorMessage(error, t)), false;
    setOutages((prev) => upsert(prev, data));
    toast.success(msg);
    return true;
  }

  async function deleteOwn(o: Outage) {
    if (!window.confirm(t.confirmDelete)) return;
    const { error } = await supabase.from("outages").delete().eq("id", o.id);
    if (error) return toast.error(errorMessage(error, t));
    // La foto se borra después del reporte; si falla, el reporte ya no la referencia.
    if (o.photo_path) await supabase.storage.from(BUCKET).remove([o.photo_path]);
    setOutages((prev) => prev.filter((p) => p.id !== o.id));
    toast.success(t.deleted);
  }

  function switchLang() {
    const next: Lang = lang === "es" ? "en" : "es";
    localStorage.setItem("ym-lang", next);
    setLang(next);
  }

  const sheetOpen = expanded || reporting;

  return (
    <div className="relative h-dvh overflow-hidden bg-[#0a0e14]">
      <Toaster theme="dark" position="top-center" richColors closeButton />

      {/* Mapa a pantalla completa */}
      <MapView
        t={t}
        outages={visible}
        selectedId={selectedId}
        onReady={setApi}
        onSelect={(o) => {
          setSelectedId(o?.id ?? null);
          if (o) setExpanded(false);
        }}
        renderPopup={(o) => (
          <PopupCard
            t={t}
            o={o}
            now={now}
            mine={!!userId && o.user_id === userId}
            onVote={(k) => vote(o, k)}
            onMarkBack={() => updateOwn(o, { status: "restored" }, t.markedBack)}
            onClose={() => setSelectedId(null)}
          />
        )}
        controls={
          <button onClick={locateMe} className="ym-glass ym-ctrl" aria-label={t.myArea} title={t.myArea}>
            <Icon name="locate" size={20} className="text-cyan-300" />
            <span className="hidden md:inline">{t.myArea}</span>
          </button>
        }
      />

      {/* Barra superior */}
      <header className="ym-glass absolute left-2 right-2 top-2 z-[20] px-4 py-2 md:left-3 md:right-[404px] md:top-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-lg font-extrabold tracking-tight">
            Ya <span className="text-cyan-300">Mis</span>
            <span className="text-amber-300">mo</span>
          </h1>
          <span className="hidden text-sm text-slate-400 lg:inline">{t.tagline}</span>
          <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">
            <span className="ym-live-dot inline-block h-2 w-2 rounded-full bg-red-500" /> {t.live}
          </span>
          <span className="ml-auto flex items-center gap-1.5 text-sm font-medium tabular-nums">
            <Icon name="water" size={17} className="text-cyan-300" /> {waterCount}
            <span className="hidden sm:inline">{t.noWater}</span>
            <span className="text-slate-600">·</span>
            <Icon name="power" size={17} className="text-amber-300" /> {powerCount}
            <span className="hidden sm:inline">{t.noPower}</span>
          </span>
          <button
            onClick={switchLang}
            aria-label="Cambiar idioma / Change language"
            className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-slate-300 ring-1 ring-white/10 hover:bg-white/10"
          >
            <Icon name="lang" size={14} />
            <span className={lang === "es" ? "text-white" : "text-slate-500"}>ES</span>
            <span className="text-slate-600">/</span>
            <span className={lang === "en" ? "text-white" : "text-slate-500"}>EN</span>
          </button>
        </div>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
          <span className="lg:hidden">{t.tagline} · </span>
          {t.origin}
        </p>
      </header>

      {/* Pin de reporte: fijo, con sombra elíptica en el suelo */}
      {reporting && (
        <div className="pointer-events-none absolute inset-0 z-[15]">
          <div ref={pinRef} className="ym-report-pin absolute h-0 w-0">
            <span className="ym-pin-shadow" />
            <div className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center">
              <span className="ym-glass mb-1 whitespace-nowrap px-2 py-0.5 text-[11px]">{t.moveMap}</span>
              <Icon name="pin" size={46} className="ym-pin-bounce text-red-400 drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]" />
            </div>
          </div>
        </div>
      )}

      {!reporting && (
        <button
          onClick={() => {
            setReporting(true);
            setExpanded(true);
            setSelectedId(null);
          }}
          className={`fixed left-1/2 z-[40] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-cyan-400 to-amber-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-xl ring-2 ring-black/40 md:absolute md:bottom-6 md:left-[calc((100%-392px)/2)] ${
            expanded ? "bottom-4" : "bottom-[165px]"
          }`}
        >
          <Icon name="megaphone" size={18} /> {t.reportCta}
        </button>
      )}

      {/* Panel: hoja inferior (móvil) / lateral flotante (portátil) */}
      <aside
        data-expanded={sheetOpen}
        className={`ym-sheet ym-glass-panel fixed inset-x-0 bottom-0 z-[30] flex flex-col rounded-t-2xl md:absolute md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:h-auto md:max-h-none md:w-[380px] md:rounded-2xl ${
          reporting ? "max-h-[64dvh]" : "h-[70dvh]"
        }`}
      >
        <button
          aria-label={sheetOpen ? t.collapse : t.expand}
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
            t={t}
            busy={busy}
            placeLabel={placeLabel}
            note={note}
            photo={photo}
            setPlaceLabel={setPlaceLabel}
            setNote={setNote}
            setPhoto={setPhoto}
            onReport={report}
            onLocate={locateMe}
            onCancel={() => setReporting(false)}
          />
        ) : (
          <>
            <div className="px-4 pb-2 md:pt-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-300">
                  {showResolved ? t.outages : t.activeOutages}
                </h2>
                <span className="text-xs text-slate-500">
                  {visible.length} {t.onMap}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="flex rounded-xl bg-black/30 p-0.5 text-xs font-medium">
                  {(["all", "water", "power"] as Filter[]).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFilter(f)}
                      className={`flex items-center gap-1 rounded-[10px] px-2.5 py-1 ${
                        filter === f ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {f !== "all" && (
                        <Icon name={f} size={14} className={f === "water" ? "text-cyan-300" : "text-amber-300"} />
                      )}
                      {f === "all" ? t.filterAll : f === "water" ? t.filterWater : t.filterPower}
                    </button>
                  ))}
                </div>
                <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] leading-tight text-slate-400">
                  <input
                    type="checkbox"
                    checked={showResolved}
                    onChange={(e) => setShowResolved(e.target.checked)}
                    className="peer sr-only"
                  />
                  <span className="relative h-4 w-7 shrink-0 rounded-full bg-white/15 transition peer-checked:bg-emerald-500 after:absolute after:left-0.5 after:top-0.5 after:h-3 after:w-3 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-3" />
                  <span className="max-w-[120px]">{t.showResolved}</span>
                </label>
              </div>
            </div>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-20 md:pb-4">
              {loading && <li className="px-1 text-sm text-slate-400">{t.loading}</li>}
              {!loading && visible.length === 0 && <li className="px-1 text-sm text-slate-400">{t.empty}</li>}
              {visible.map((o) => (
                <OutageItem
                  key={o.id}
                  t={t}
                  o={o}
                  now={now}
                  zoneCount={o.status === "active" ? cellCounts.get(cellKey(o)) ?? 1 : 1}
                  mine={!!userId && o.user_id === userId}
                  selected={selectedId === o.id}
                  onSelect={() => {
                    flyTo(o);
                    setExpanded(false);
                  }}
                  onVote={(k) => vote(o, k)}
                  onMarkBack={() => updateOwn(o, { status: "restored" }, t.markedBack)}
                  onSave={(patch) => updateOwn(o, patch, t.saved)}
                  onDelete={() => deleteOwn(o)}
                />
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}

function PopupCard({
  t,
  o,
  now,
  mine,
  onVote,
  onMarkBack,
  onClose,
}: {
  t: Dict;
  o: Outage;
  now: number;
  mine: boolean;
  onVote: (kind: "confirm" | "restored") => void;
  onMarkBack: () => void;
  onClose: () => void;
}) {
  const service = o.service as Service;
  const restored = o.status === "restored";
  const color = restored ? "text-emerald-300" : service === "water" ? "text-cyan-300" : "text-amber-300";
  return (
    <div className="w-[260px] p-3 text-slate-100">
      <div className="flex items-start gap-2">
        <Icon name={restored ? "restored" : service} size={24} className={color} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{o.place_label || t.unnamed}</p>
          <p className={`text-sm ${color}`}>{outageTimeText(t, o, now)}</p>
        </div>
        <button onClick={onClose} aria-label={t.close} className="rounded-xl p-1 text-slate-400 hover:bg-white/10 hover:text-white">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span className="flex items-center gap-1">
          <Icon name="users" size={15} /> {o.confirm_count} {t.confirmations}
        </span>
        {o.is_demo && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">{t.demo}</span>}
        {mine && <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-[10px] uppercase text-cyan-300">{t.mine}</span>}
      </div>
      {!restored && (
        <div className="mt-2.5 flex gap-2">
          {!mine && (
            <button
              onClick={() => onVote("confirm")}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-white/10 px-2 py-1.5 text-sm font-medium hover:bg-white/20"
            >
              <Icon name="plus" size={15} /> {t.meToo}
            </button>
          )}
          <button
            onClick={() => (mine ? onMarkBack() : onVote("restored"))}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500/20 px-2 py-1.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/30"
          >
            <Icon name="checkCircle" size={15} /> {t.itsBack}
          </button>
        </div>
      )}
    </div>
  );
}

function outageTimeText(t: Dict, o: Outage, now: number) {
  const since = new Date(o.created_at).getTime();
  return o.status === "restored"
    ? `${t.backAfter} ${formatDuration(new Date(o.restored_at ?? now).getTime() - since)}`
    : `${o.service === "water" ? t.sinceWater : t.sincePower} ${formatDuration(now - since)}`;
}

function OutageItem({
  t,
  o,
  now,
  zoneCount,
  mine,
  selected,
  onSelect,
  onVote,
  onMarkBack,
  onSave,
  onDelete,
}: {
  t: Dict;
  o: Outage;
  now: number;
  zoneCount: number;
  mine: boolean;
  selected: boolean;
  onSelect: () => void;
  onVote: (kind: "confirm" | "restored") => void;
  onMarkBack: () => void;
  onSave: (patch: { note: string | null; place_label: string | null }) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editPlace, setEditPlace] = useState(o.place_label ?? "");
  const [editNote, setEditNote] = useState(o.note ?? "");
  const service = o.service as Service;
  const restored = o.status === "restored";
  const timeText = outageTimeText(t, o, now);
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <li
      onClick={onSelect}
      className={`cursor-pointer rounded-2xl border p-3 transition ${
        selected ? "border-cyan-300/50 bg-white/10" : "border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]"
      } ${restored ? "opacity-80" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            restored ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40" : service === "water" ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/40" : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/40"
          }`}
        >
          <Icon name={restored ? "restored" : service} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate font-semibold">{o.place_label || t.unnamed}</p>
            {o.is_demo && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-400">{t.demo}</span>
            )}
            {mine && (
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-medium uppercase text-cyan-300">{t.mine}</span>
            )}
          </div>
          <p
            className={`flex items-center gap-1 text-sm ${
              restored ? "text-emerald-300" : service === "water" ? "text-cyan-300" : "text-amber-300"
            }`}
          >
            <Icon name="clock" size={14} /> {timeText}
          </p>
          {o.note && !editing && <p className="mt-1 break-words text-sm text-slate-400">“{o.note}”</p>}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <Icon name="users" size={13} /> {o.confirm_count} {t.confirmations}
            </span>
            {zoneCount > 1 && (
              <span className="flex items-center gap-1 text-violet-300">
                <Icon name="layers" size={13} /> {t.zoneWith(zoneCount)}
              </span>
            )}
          </div>
        </div>
        {o.photo_path && (
          <a href={photoUrl(o.photo_path)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoUrl(o.photo_path)}
              alt={t.photoAlt}
              loading="lazy"
              className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
            />
          </a>
        )}
      </div>

      {editing && (
        <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
          <input
            value={editPlace}
            onChange={(e) => setEditPlace(e.target.value)}
            maxLength={80}
            placeholder={t.placePh}
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-sm outline-none focus:border-cyan-400"
          />
          <textarea
            value={editNote}
            onChange={(e) => setEditNote(e.target.value)}
            maxLength={280}
            rows={2}
            placeholder={t.notePh}
            className="w-full resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-sm outline-none focus:border-cyan-400"
          />
          <div className="flex gap-2">
            <button
              onClick={async () => {
                const ok = await onSave({ place_label: editPlace.trim() || null, note: editNote.trim() || null });
                if (ok) setEditing(false);
              }}
              className="flex-1 rounded-xl bg-cyan-600 px-2 py-1.5 text-sm font-semibold hover:bg-cyan-500"
            >
              {t.save}
            </button>
            <button onClick={() => setEditing(false)} className="flex-1 rounded-xl bg-white/10 px-2 py-1.5 text-sm hover:bg-white/20">
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      {!restored && !editing && (
        <div className="mt-2 flex gap-2">
          {!mine && (
            <button
              onClick={stop(() => onVote("confirm"))}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2 py-1.5 text-sm font-medium hover:bg-white/20"
            >
              <Icon name="plus" size={15} /> {t.meToo}
            </button>
          )}
          <button
            onClick={stop(() => (mine ? onMarkBack() : onVote("restored")))}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/25 px-2 py-1.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/40"
          >
            <Icon name="checkCircle" size={15} /> {t.itsBack}
          </button>
        </div>
      )}

      {mine && !editing && (
        <div className="mt-2 flex justify-end gap-3 text-xs">
          <button
            onClick={stop(() => {
              setEditPlace(o.place_label ?? "");
              setEditNote(o.note ?? "");
              setEditing(true);
            })}
            className="flex items-center gap-1 text-slate-400 hover:text-white"
          >
            <Icon name="edit" size={13} /> {t.edit}
          </button>
          <button onClick={stop(onDelete)} className="flex items-center gap-1 text-red-400/80 hover:text-red-300">
            <Icon name="trash" size={13} /> {t.delete}
          </button>
        </div>
      )}
    </li>
  );
}

function ReportForm({
  t,
  busy,
  placeLabel,
  note,
  photo,
  setPlaceLabel,
  setNote,
  setPhoto,
  onReport,
  onLocate,
  onCancel,
}: {
  t: Dict;
  busy: boolean;
  placeLabel: string;
  note: string;
  photo: File | null;
  setPlaceLabel: (v: string) => void;
  setNote: (v: string) => void;
  setPhoto: (f: File | null) => void;
  onReport: (s: Service) => void;
  onLocate: () => void;
  onCancel: () => void;
}) {
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 md:pt-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold">{t.whatsOut}</h2>
        <button onClick={onCancel} className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
          <Icon name="close" size={15} /> {t.cancel}
        </button>
      </div>
      <p className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
        <Icon name="pin" size={14} className="text-red-400" /> {t.pinHelp}
        <button onClick={onLocate} className="flex items-center gap-1 font-medium text-cyan-400 underline">
          <Icon name="locate" size={13} /> {t.useMyLocation}
        </button>
      </p>
      <input
        value={placeLabel}
        onChange={(e) => setPlaceLabel(e.target.value)}
        maxLength={80}
        placeholder={t.placePh}
        className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-cyan-400"
      />
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={280}
        rows={2}
        placeholder={t.notePh}
        className="resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-cyan-400"
      />
      {preview ? (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t.photoAlt} className="h-14 w-14 rounded-xl object-cover ring-1 ring-white/10" />
          <button onClick={() => setPhoto(null)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white">
            <Icon name="close" size={13} /> {t.removePhoto}
          </button>
        </div>
      ) : (
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/15 px-3 py-2 text-sm text-slate-400 hover:border-white/30 hover:text-slate-200">
          <Icon name="camera" size={16} /> {t.addPhoto}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </label>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button
          disabled={busy}
          onClick={() => onReport("water")}
          className="flex items-center justify-center gap-2 rounded-2xl bg-cyan-400 py-4 text-lg font-bold text-slate-950 shadow-lg hover:bg-cyan-300 disabled:opacity-50"
        >
          <Icon name="water" size={22} /> {t.water}
        </button>
        <button
          disabled={busy}
          onClick={() => onReport("power")}
          className="flex items-center justify-center gap-2 rounded-2xl bg-amber-400 py-4 text-lg font-bold text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-50"
        >
          <Icon name="power" size={22} /> {t.power}
        </button>
      </div>
      <p className="text-[11px] text-slate-500">{t.noSignup}</p>
    </div>
  );
}
