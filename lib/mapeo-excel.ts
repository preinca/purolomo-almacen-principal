import fs from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { parseLocation } from "./warehouse";

export type PaletaMapeo = {
  locationId: string;
  lotId: string;
  productCode: string;
  productName: string;
  receivedAt: string;
  expiresAt: string;
  weightKg: number;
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

function sheetMatrix(name: string, zip: Record<string, Uint8Array>, strings: string[]) {
  const wb = strFromU8(zip["xl/workbook.xml"]);
  const rels = strFromU8(zip["xl/_rels/workbook.xml.rels"]);
  const id = [...wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)].find((m) => m[1] === name)?.[2];
  if (!id) return null;
  const target = [...rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)].find((m) => m[1] === id)?.[2];
  if (!target) return null;
  const sheetPath = "xl/" + target.replace(/^\//, "").replace(/^\.\.\//, "");
  const xml = strFromU8(zip[sheetPath]);
  const cells = new Map<string, string>();
  let maxR = 0;
  let maxC = 0;
  for (const m of xml.matchAll(/<c r="([^"]+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const pos = colRow(m[1]);
    if (!pos || m[3] == null) continue;
    const val = cellValue(`<c r="${m[1]}"${m[2]}>${m[3]}</c>`, strings).trim();
    if (val === "") continue;
    cells.set(`${pos.row},${pos.col}`, val);
    maxR = Math.max(maxR, pos.row);
    maxC = Math.max(maxC, pos.col);
  }
  const matrix: string[][] = [];
  for (let r = 0; r <= maxR; r += 1) {
    const row: string[] = [];
    for (let c = 0; c <= maxC; c += 1) row.push(cells.get(`${r},${c}`) ?? "");
    matrix.push(row);
  }
  return matrix;
}

function fechaEscrita(raw: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (match[3].length === 2) year += 2000;
  else if (match[3].length === 3 && year >= 200 && year <= 209) year = 2020 + (year - 200);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function fechaExcelSerial(raw: string) {
  const escrita = fechaEscrita(raw);
  if (escrita) return escrita;
  const serial = Number(raw);
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function leerPaletasDeMapeo(archivo: string, racks: number[]): PaletaMapeo[] {
  const zip = unzipSync(fs.readFileSync(archivo));
  const strings = sharedStrings(strFromU8(zip["xl/sharedStrings.xml"] ?? new Uint8Array()));
  const paletas: PaletaMapeo[] = [];
  for (const rack of racks) {
    const sheet = `Rack ${String(rack).padStart(2, "0")}`;
    const matrix = sheetMatrix(sheet, zip, strings);
    if (!matrix) throw new Error(`No se encontró la pestaña ${sheet}.`);
    for (let r = 2; r < matrix.length; r += 8) {
      const locRow = matrix[r];
      if (!locRow?.[1]?.match(/^\d{2}[ABCD]\d{2}$/)) continue;
      for (let c = 1; c <= 4; c += 1) {
        const locationId = locRow[c].toUpperCase();
        const parsed = parseLocation(locationId);
        if (!parsed || parsed.rack !== rack) continue;
        const lotRaw = matrix[r + 2]?.[c]?.trim();
        const receivedAt = fechaExcelSerial(matrix[r + 3]?.[c] ?? "");
        const expiresAt = fechaExcelSerial(matrix[r + 4]?.[c] ?? "");
        const productCode = matrix[r + 5]?.[c]?.trim().toUpperCase();
        const productName = matrix[r + 6]?.[c]?.trim() ?? "";
        const weightKg = Number(String(matrix[r + 7]?.[c] ?? "").replace(",", "."));
        if (!productCode || !Number.isFinite(weightKg) || weightKg <= 0) continue;
        if (productName.toUpperCase() === "VACIO") continue;
        if (!receivedAt || !expiresAt) continue;
        if (receivedAt < "2000-01-01" || expiresAt < "2000-01-01") continue;
        if (!lotRaw) throw new Error(`Falta número de lote en ${locationId}.`);
        const lotId = lotRaw.replace(/\s+/g, "");
        if (lotId.includes("|")) throw new Error(`Lote inválido en ${locationId}: ${lotId}`);
        paletas.push({ locationId, lotId, productCode, productName, receivedAt, expiresAt, weightKg });
      }
    }
  }
  return paletas;
}