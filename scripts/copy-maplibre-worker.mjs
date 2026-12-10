// MapLibre 6 calcula la URL de su Web Worker en tiempo de ejecución (import.meta.url),
// así que el bundler no la publica. Se copia a public/ con la versión en el nombre.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("node_modules/maplibre-gl/package.json", "utf8"));
const src = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "utf8")
  .replace(/\n\/\/# sourceMappingURL=.*$/m, "");
mkdirSync("public/maplibre", { recursive: true });
writeFileSync(`public/maplibre/maplibre-gl-worker-${version}.mjs`, src);
console.log(`maplibre worker ${version} → public/maplibre/`);
