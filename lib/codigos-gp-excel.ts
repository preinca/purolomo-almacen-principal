import fs from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { nombreEsAisladoDeSoya } from "./alergenos";

export type FilaCodigoGp = {
  code: string;
  name: string;
  allergen: boolean;
  packaging: boolean;
};

function sharedStrings(xml: string) {
  const out: string[] = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const t = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("");
    out.push(t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  }
  return out;
}

function cellValue(cell: string, strings: string[]) {
  const t = /t="([^"]+)"/.exec(cell)?.[1];
  if (t === "s") {
    const v = Number(/<v>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? "");
    return strings[v] ?? "";
  }
  if (t === "inlineStr") {
    return [...cell.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
      .map((x) => x[1])
      .join("")
      .replace(/&amp;/g, "&");
  }
  return /<v>([\s\S]*?)<\/v>/.exec(cell)?.[1] ?? "";
}

function colRow(ref: string) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col: col - 1, row: Number(m[2]) - 1 };
}

function sheetRows(zip: Record<string, Uint8Array>, sheetName: string, strings: string[]) {
  const wb = strFromU8(zip["xl/workbook.xml"]);
  const rels = strFromU8(zip["xl/_rels/workbook.xml.rels"]);
  const id = [...wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find((m) => m[1] === sheetName)?.[2];
  if (!id) return null;
  const target = [...rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].find((m) => m[1] === id)?.[2];
  if (!target) return null;
  const sheetPath = "xl/" + target.replace(/^\//, "").replace(/^\.\.\//, "");
  const xml = strFromU8(zip[sheetPath]);
  const cells = new Map<string, string>();
  for (const m of xml.matchAll(/<c r="([^"]+)"[^>]*>([\s\S]*?)<\/c>/g)) {
    const pos = colRow(m[1]);
    if (!pos) continue;
    const val = cellValue(m[0], strings).trim();
    if (val) cells.set(`${pos.row},${pos.col}`, val);
  }
  const byRow = new Map<number, Map<number, string>>();
  for (const [key, val] of cells) {
    const [rs, cs] = key.split(",");
    const row = Number(rs);
    const col = Number(cs);
    if (!byRow.has(row)) byRow.set(row, new Map());
    byRow.get(row)!.set(col, val);
  }
  return byRow;
}

function marcadoAlergeno(text: string) {
  const plain = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (plain.includes("alergeno") || plain.includes("alérgeno")) return true;
  if (nombreEsAisladoDeSoya(text)) return true;
  if (/\bharina\b/.test(plain) && /\btrigo\b/.test(plain)) return true;
  if (/\b(texturizada|aislado|proteina|proteína)\b/.test(plain) && /\b(soya|soja)\b/.test(plain)) return true;
  if (/\b(gluten|leche|huevo|mostaza|apio|sesamo|sésamo|crustaceo|crustáceo)\b/.test(plain)) {
    if (plain.includes("sin ") || plain.includes("libre de")) return false;
    return true;
  }
  return false;
}

export function medidaEmpaquePorNombre(name: string): "m" | "u" {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  if (/etiqueta|tripa|clip|bolsa|caja|lámina|lamina|mecatillo|loop|cartón|carton|bobina|funda|saco\b|unidad/.test(plain)) return "u";
  return "m";
}

export function unidadPorDefecto(packaging: boolean, measure: "kg" | "m" | "u") {
  if (!packaging) return "saco";
  if (measure === "u") return "unidad";
  return "rollo";
}

function esCodigoProducto(code: string) {
  return /^[A-Z]{2,4}M\d{4,6}$/.test(code) || /^MP-\d{4}$/.test(code);
}

export function leerFilasCodigosGp(archivo: string): FilaCodigoGp[] {
  const zip = unzipSync(fs.readFileSync(archivo));
  const strings = sharedStrings(strFromU8(zip["xl/sharedStrings.xml"] ?? new Uint8Array()));
  const wb = strFromU8(zip["xl/workbook.xml"]);
  const sheetName = [...wb.matchAll(/<sheet[^>]*name="([^"]+)"/g)].map((m) => m[1])[0];
  if (!sheetName) throw new Error("El archivo no tiene pestañas.");
  const byRow = sheetRows(zip, sheetName, strings);
  if (!byRow) throw new Error(`No se pudo leer ${sheetName}.`);
  const out: FilaCodigoGp[] = [];
  const seen = new Set<string>();
  for (const row of [...byRow.keys()].sort((a, b) => a - b)) {
    const cols = byRow.get(row)!;
    const code = (cols.get(0) ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const name = (cols.get(1) ?? cols.get(0) ?? "").trim().replace(/\s+/g, " ");
    if (!code || !esCodigoProducto(code)) continue;
    if (seen.has(code)) continue;
    seen.add(code);
    const packaging = code.startsWith("ME");
    const materia = code.startsWith("MP");
    if (!packaging && !materia) continue;
    const allergen = marcadoAlergeno(`${name} ${cols.get(2) ?? ""}`);
    out.push({
      code,
      name: name.length >= 2 ? name : code,
      allergen,
      packaging,
    });
  }
  return out;
}