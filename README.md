# Ya Mismo · Cortes de agua y luz en vivo

**Live:** https://ya-mismo.vercel.app · **Open data feed:** https://rfabrkfhndyhzedfzfrh.supabase.co/functions/v1/feed

> Built in 90 minutes at Supabase Builder Day Manta.

![Ya Mismo en portátil](docs/screenshots/desktop.png)

[English](#english) · [Español](#español)

---

## English

### The problem
In Ecuador, *"ya mismo"* means "right away"… which can mean 5 minutes or 5 hours. Water and power cuts happen often, and nobody knows which areas are affected, how long they have been out, or when service came back. Official channels are slow, and WhatsApp groups are noisy.

**Ya Mismo** is a real-time, crowd-sourced map of water and power outages. Neighbors report an outage with one tap, and everyone sees live which areas are without service, for how long, and when it came back.

### Where it applies
Ya Mismo was born in Manta, Ecuador, but it works in any city with unreliable utilities: Latin America, Africa, South Asia. Only the initial map view and the demo data are about Manta.

### Features
- 🗺️ Live map with pulsing markers. Markers grow with confirmations, and restored outages turn green.
- ⚡ One-tap reports: drag the map under the pin, then tap **Water** or **Power**. You can add an area name, a note and a photo.
- 👥 **"Me too"** confirms an outage. Two **"It's back"** votes close it automatically.
- ✏️ The author of a report can edit it, mark it as restored or delete it.
- 🔎 Filters (All / Water / Power) and a toggle to show outages resolved in the last 24 h.
- 🧩 Nearby reports are grouped into ~500 m cells ("Area with N reports").
- 🌐 Spanish and English UI. The default follows the browser language.
- 📱 Responsive: full-screen map with a bottom sheet on phones, and a fixed side panel on laptops. It can be installed as a PWA.
- 🔓 No sign-up. An anonymous session is created only when you first report or vote.

![Mobile](docs/screenshots/mobile.png)

### Supabase features used
| Feature | How it is used |
|---|---|
| **Database + RLS** | `outages` and `outage_votes` tables. RLS policies plus column-level `GRANT`s mean clients can't touch counters, `user_id` or `is_demo`. Triggers handle vote counting, the 2-vote consensus, `restored_at` and the anti-spam limit (5 reports / 10 min). A **pg_cron** job resets the demo data every 15 min so it never goes stale. |
| **Anonymous Auth** | `signInAnonymously()` runs lazily on the first report or vote. There is no login wall. |
| **Realtime** | `postgres_changes` on `public.outages` (INSERT, UPDATE, DELETE) updates the map, the list and the counters instantly and shows toasts. |
| **Storage** | Public `outage-photos` bucket. Users can only upload to and delete from their own `<user_id>/…` folder, photos are resized to JPEG in the browser, and a photo is deleted together with its report. |
| **Edge Functions** | `feed`: a public JSON feed of active outages within a bbox. It is open data for municipalities, media and NGOs. |

### Open data feed
```
GET https://rfabrkfhndyhzedfzfrh.supabase.co/functions/v1/feed?bbox=minLng,minLat,maxLng,maxLat
    &service=water|power      (optional)
    &include_demo=false       (optional)
```
No key is needed. CORS is open, and results are cached for 30 s.

### Try it
1. Open https://ya-mismo.vercel.app on your phone and on a laptop at the same time.
2. On the phone, tap **"¿Te dijeron 'ya mismo'? Repórtalo"**, move the map, then tap **Agua** or **Luz**.
3. Watch the laptop: the marker, the counter and a toast appear instantly.
4. Tap **"A mí también"** or **"Ya volvió"** on a report from another device.

> **Note:** reports with the **"Ejemplo"** / **"Sample"** badge are demo data (`is_demo = true`), so the map isn't empty on first visit. They reset every 15 minutes.

### Run locally
```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + publishable key
npm run dev
```
Database: `supabase link --project-ref <ref>`, then `supabase db push`. The migrations are in `supabase/migrations`.

Stack: Next.js (App Router) · TypeScript · Tailwind · Leaflet/react-leaflet · Supabase · Vercel. Map tiles: Esri World Dark Gray, © OpenStreetMap contributors.

---

## Español

### El problema
En Ecuador, *"ya mismo"* significa "en un momento"… que pueden ser 5 minutos o 5 horas. Los cortes de agua y luz son frecuentes, y nadie sabe bien qué zonas están afectadas, desde hace cuánto ni cuándo volvió el servicio.

**Ya Mismo** es un mapa colaborativo en tiempo real de cortes de agua y luz. Los vecinos reportan un corte con un toque, y todos ven en vivo qué zonas están sin servicio, desde hace cuánto y cuándo volvió.

### Dónde aplica
Nace en Manta (Ecuador), pero sirve para cualquier ciudad con servicios intermitentes: Latinoamérica, África, sur de Asia. Solo la vista inicial y los datos demo son de Manta.

### Funciones
- Mapa en vivo, con marcadores que pulsan y crecen con las confirmaciones. Los cortes resueltos pasan a verde.
- Reporte con un toque: mueve el mapa bajo el pin y toca **Agua** o **Luz**. Puedes agregar zona, nota y foto.
- **"A mí también"** confirma un corte, y dos votos de **"Ya volvió"** lo cierran solos.
- Quien creó el reporte puede editarlo, marcarlo como resuelto o eliminarlo.
- Filtros Todo / Agua / Luz e interruptor "Mostrar resueltos (últimas 24 h)".
- Los reportes cercanos se agrupan en celdas de unos 500 m ("Zona con N reportes").
- Interfaz en español e inglés, y se puede instalar como app (PWA).
- Sin registro: la sesión anónima se crea solo al reportar o votar por primera vez.

![English UI](docs/screenshots/desktop-en.png)

### Cómo probarla
1. Abre https://ya-mismo.vercel.app en el celular y en el portátil a la vez.
2. En el celular, toca **"¿Te dijeron 'ya mismo'? Repórtalo"**, mueve el mapa y toca **Agua** o **Luz**.
3. En el portátil, el marcador, el contador y el aviso aparecen al instante.
4. Desde otro dispositivo, toca **"A mí también"** o **"Ya volvió"** en un reporte.

> **Aclaración:** los reportes con la insignia **"Ejemplo"** son datos demo (`is_demo = true`), para que el mapa no se vea vacío la primera vez. Se reinician cada 15 minutos.

La tabla **Supabase features used** y la documentación del feed de datos abiertos están en la sección en inglés.

---

Built in 90 minutes at Supabase Builder Day Manta.
