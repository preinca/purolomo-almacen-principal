import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerFilasCodigosGp } from "../lib/codigos-gp-excel";
import { sincronizarCatalogoCodigosGp } from "../lib/store";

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
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

async function main() {
  loadEnv();
  const source =
    process.argv.find((arg) => arg.endsWith(".xlsx")) ??
    path.join(os.homedir(), "OneDrive", "Documents", "PREINCA", "purolomo excels", "CODIGOS GP.xlsx");
  if (!fs.existsSync(source)) {
    console.error("No se encontró:", source);
    process.exit(1);
  }
  const filas = leerFilasCodigosGp(source);
  const alergenos = filas.filter((f) => f.allergen).map((f) => f.code);
  console.log("Filas MP/ME:", filas.length, "· alérgenos en lista:", alergenos.join(", "));
  const result = await sincronizarCatalogoCodigosGp(filas);
  console.log("Catálogo sincronizado:", result);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});