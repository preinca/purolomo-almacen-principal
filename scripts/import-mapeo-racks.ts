import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerPaletasDeMapeo } from "../lib/mapeo-excel";
import { sincronizarRacksDesdeMapeo } from "../lib/store";

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(process.cwd(), name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

async function main() {
  loadEnv();
  const dry = process.argv.includes("--dry-run");
  const racks = [1, 2];
  const source =
    process.argv.find((arg) => !arg.startsWith("-") && arg.endsWith(".xlsx")) ??
    path.join(os.homedir(), "OneDrive", "Documents", "PREINCA", "purolomo excels", "MAPEO DEL ALMACEN PRINCIPAL.xlsx");
  const archivo = fs.existsSync(source) ? source : path.join(os.tmpdir(), "mapeo.xlsx");
  if (!fs.existsSync(archivo)) {
    console.error("No se encontró el Excel de mapeo:", source);
    process.exit(1);
  }
  const paletas = leerPaletasDeMapeo(archivo, racks);
  console.log("Archivo:", archivo);
  console.log("Paletas leídas:", paletas.length, "en racks", racks.join(", "));
  if (dry) {
    const lots = new Set(paletas.map((p) => p.lotId));
    const codes = new Set(paletas.map((p) => p.productCode));
    console.log("Lotes distintos:", lots.size, "· Productos:", [...codes].join(", "));
    console.log("Dry-run: no se escribió la base de datos.");
    return;
  }
  if (!process.env.DATABASE_URL && process.env.ALMACEN_FILE == null) {
    console.error("Falta DATABASE_URL o ALMACEN_FILE para guardar.");
    process.exit(1);
  }
  const result = await sincronizarRacksDesdeMapeo(paletas, racks);
  console.log("Listo:", result);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});