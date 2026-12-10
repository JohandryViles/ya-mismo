# Ya Mismo · Cortes e incidentes en vivo

**Live:** https://ya-mismo.vercel.app · **Open data feed:** https://rfabrkfhndyhzedfzfrh.supabase.co/functions/v1/feed

> Built in 90 minutes at Supabase Builder Day Manta.

![Ya Mismo: 3D satellite map of Manta with live reports](docs/screenshots/desktop.jpg)

[English](#english) · [Español](#español)

---

## English

### The problem
In Ecuador, *"ya mismo"* means "right away"… which can mean 5 minutes or 5 hours. Water and power cuts happen often. In the rainy season there are also floods, landslides, fallen trees and downed power lines, and nobody knows quickly where they are, how long they have been there, or when they were cleared. Official channels are slow, and WhatsApp groups are noisy.

**Ya Mismo** is a real-time, crowd-sourced map of utility outages and urgent street incidents. Neighbors report with one tap, and everyone sees live what is happening, where, for how long, and when it was resolved.

### Where it applies
Ya Mismo was born in Manta, Ecuador, but it works in any city with unreliable utilities or seasonal hazards: Latin America, Africa, South Asia. Only the initial map view and the demo data are about Manta.

### What you can report
| Group | Categories |
|---|---|
| **Utilities** | No water · No power · No internet |
| **Roads & traffic** | Car crash · Accident with injuries · Badly damaged road · Road blocked · Fallen tree |
| **Hazards & weather** | Flooding · Landslide · Earthquake damage · Downed power lines · Fire |

A utility outage "comes back"; an incident "gets resolved". The UI wording follows that difference.

### Features
- 🌍 3D map built with MapLibre GL JS. The intro flies from the globe down to the city. There are three styles: **Satellite 3D** (Esri imagery + 3D buildings + street names), **Night/Light 3D** and **Light 2D**. Controls include a compass with pitch, a 2D/3D toggle, a **Global view** and **My area**.
- 📍 Glass markers with duotone icons that grow with confirmations. Active reports pulse, resolved ones turn soft green, and tapping a marker opens a card where you can vote.
- ⚡ Reporting: drag the map under the pin, pick a category, and you're done. You can add a place, a note and a photo.
- 👥 **"Me too"** confirms a report. Two **"It's back" / "It's resolved"** votes close it automatically.
- ✏️ The author of a report can edit it, mark it as resolved or delete it (the photo is deleted too).
- 🔎 Filters (All / Utilities / Roads / Hazards) and a toggle to show reports resolved in the last 24 h.
- 🧩 Nearby reports are grouped into ~500 m cells ("Area with N reports"). The map uses native clustering at low zoom or when more than 150 points are on screen.
- 🌗 Light and dark mode with a calm, low-saturation palette. Spanish and English UI. Both follow the system by default.
- 📱 Responsive: full-screen map with a bottom sheet on phones, and a floating side panel on laptops. It can be installed as a PWA.
- 🚀 Performance: phones with ≤ 4 GB of RAM or Save-Data start in Light 2D with a short intro, Realtime events are batched into one animation frame, and markers are updated in place.
- 🔓 No sign-up. An anonymous session is created only when you first report or vote.

![Report form and mobile view](docs/screenshots/report.jpg)

![Mobile](docs/screenshots/mobile.jpg)

### Supabase features used
| Feature | How it is used |
|---|---|
| **Database + RLS** | `outages` and `outage_votes` tables. RLS policies plus column-level `GRANT`s mean clients can't touch counters, `user_id` or `is_demo`. Triggers handle vote counting, the 2-vote consensus, `restored_at` and the anti-spam limit (5 reports / 10 min). A **pg_cron** job resets the demo data every 15 min so it never goes stale. |
| **Anonymous Auth** | `signInAnonymously()` runs lazily on the first report or vote. There is no login wall. |
| **Realtime** | `postgres_changes` on `public.outages` (INSERT, UPDATE, DELETE) updates the map, the list and the counters instantly and shows toasts. |
| **Storage** | Public `outage-photos` bucket. Users can only upload to and delete from their own `<user_id>/…` folder, photos are resized to JPEG in the browser, and a photo is deleted together with its report. |
| **Edge Functions** | `feed`: a public JSON feed of active reports within a bbox. It is open data for municipalities, media and NGOs. |

### Open data feed
```
GET https://rfabrkfhndyhzedfzfrh.supabase.co/functions/v1/feed?bbox=minLng,minLat,maxLng,maxLat
    &service=<category>       (optional: water, power, internet, crash, injury, road, blocked,
                                         tree, flood, landslide, quake, cables, fire)
    &include_demo=false       (optional)
```
No key is needed. CORS is open, and results are cached for 30 s.

### Try it
1. Open https://ya-mismo.vercel.app on your phone and on a laptop at the same time.
2. On the phone, tap **"¿Te dijeron 'ya mismo'? Repórtalo"**, move the map, pick a category and tap **Reportar**.
3. Watch the laptop: the marker, the counter and a toast appear instantly.
4. Tap a marker on the other device and press **"A mí también"** or **"Ya volvió" / "Ya se resolvió"**.

> **Note:** reports with the **"Ejemplo"** / **"Sample"** badge are demo data (`is_demo = true`), so the map isn't empty on first visit. They reset every 15 minutes.

![Light mode](docs/screenshots/desktop-light.jpg)

### Run locally
```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + publishable key
npm run dev
```
Database: `supabase link --project-ref <ref>`, then `supabase db push`. The migrations are in `supabase/migrations`.

Stack: Next.js (App Router) · TypeScript · Tailwind · MapLibre GL JS · Phosphor Icons · Supabase · Vercel.
Map data: imagery © Esri, Vantor, Earthstar Geographics, and the GIS User Community · vector tiles and styles by [OpenFreeMap](https://openfreemap.org) · © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

---

## Español

### El problema
En Ecuador, *"ya mismo"* significa "en un momento"… que pueden ser 5 minutos o 5 horas. Los cortes de agua y luz son frecuentes. En temporada de lluvias también hay inundaciones, deslaves, árboles y cables caídos, y nadie sabe rápido dónde están, desde hace cuánto ni cuándo se resolvieron.

**Ya Mismo** es un mapa colaborativo en tiempo real de cortes de servicios e incidentes urgentes en la calle. Los vecinos reportan con un toque, y todos ven en vivo qué pasa, dónde, desde hace cuánto y cuándo se resolvió.

### Dónde aplica
Nace en Manta (Ecuador), pero sirve para cualquier ciudad con servicios intermitentes o riesgos de temporada: Latinoamérica, África, sur de Asia. Solo la vista inicial y los datos demo son de Manta.

### Qué se puede reportar
| Grupo | Categorías |
|---|---|
| **Servicios** | Sin agua · Sin luz · Sin internet |
| **Vías y tránsito** | Choque · Accidente con heridos · Calle muy dañada · Vía bloqueada · Árbol caído |
| **Riesgos y clima** | Inundación · Deslave · Daños por temblor · Cables caídos · Incendio |

### Funciones
- Mapa 3D con MapLibre, con una intro que vuela del globo a la ciudad. Tiene tres estilos (**Satélite 3D**, **Noche/Claro 3D** y **2D ligero**), brújula, botón 2D/3D, **Vista global** y **Mi zona**.
- Marcadores con íconos duotono que crecen con las confirmaciones. Al tocarlos se abre una tarjeta para votar.
- Para reportar, mueves el mapa bajo el pin, eliges la categoría y listo. Puedes agregar zona, nota y foto.
- **"A mí también"** confirma un reporte, y dos votos de **"Ya volvió" / "Ya se resolvió"** lo cierran solos.
- Quien creó el reporte puede editarlo, marcarlo como resuelto o eliminarlo (la foto se borra también).
- Filtros Todo / Servicios / Vías / Riesgos e interruptor "Mostrar resueltos (últimas 24 h)".
- Modo claro y oscuro con una paleta suave, interfaz en español e inglés, y se puede instalar como app (PWA).
- Sin registro: la sesión anónima se crea solo al reportar o votar por primera vez.

### Cómo probarla
1. Abre https://ya-mismo.vercel.app en el celular y en el portátil a la vez.
2. En el celular, toca **"¿Te dijeron 'ya mismo'? Repórtalo"**, mueve el mapa, elige una categoría y toca **Reportar**.
3. En el portátil, el marcador, el contador y el aviso aparecen al instante.
4. Desde otro dispositivo, toca el marcador y pulsa **"A mí también"** o **"Ya volvió" / "Ya se resolvió"**.

> **Aclaración:** los reportes con la insignia **"Ejemplo"** son datos demo (`is_demo = true`), para que el mapa no se vea vacío la primera vez. Se reinician cada 15 minutos.

La tabla **Supabase features used** y la documentación del feed de datos abiertos están en la sección en inglés.

---

Built in 90 minutes at Supabase Builder Day Manta.
