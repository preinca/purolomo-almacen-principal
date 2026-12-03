import fs from "node:fs";
import path from "node:path";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import QRCode from "qrcode";
import { lotQrPayload } from "./qr";
import type { Measure } from "./types";

export type PlanillaPaleta = {
  lotId: string;
  locationId: string;
  pallet: number | null;
  shared?: boolean;
  productCode: string;
  productName: string;
  allergen?: boolean;
  units: number;
  weightPerUnit: number;
  receivedAt: string;
  expiresAt: string;
  documentRef: string;
  measure: Measure;
};

const PLANTILLA = path.join(process.cwd(), "plantillas", "22-LIF-018.xlsx");
const EMU_POR_PULGADA = 914400;
const EMU_POR_PIXEL = 9525;
const EMU_POR_PUNTO = 12700;

function xml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function celda(hoja: string, ref: string, value: string | number) {
  const encontrado = hoja.match(new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`));
  if (!encontrado) throw new Error(`La planilla no tiene la celda ${ref}.`);
  const estilo = encontrado[1].replace(/\s+t="[^"]*"/, "").match(/\ss="[^"]*"/)?.[0] ?? "";
  const inner =
    value === ""
      ? `<c r="${ref}"${estilo}/>`
      : typeof value === "number"
        ? `<c r="${ref}"${estilo}><v>${value}</v></c>`
        : `<c r="${ref}"${estilo} t="inlineStr"><is><t>${xml(value)}</t></is></c>`;
  return hoja.replace(encontrado[0], inner);
}

function valorCache(hoja: string, ref: string, value: number) {
  const encontrado = hoja.match(new RegExp(`(<c r="${ref}"[^>]*>[\\s\\S]*?<v>)[\\s\\S]*?(</v>)`));
  if (!encontrado) throw new Error(`La planilla no tiene el total ${ref}.`);
  return hoja.replace(encontrado[0], `${encontrado[1]}${value}${encontrado[2]}`);
}

function serieExcel(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return null;
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000);
}

function referencia(paleta: PlanillaPaleta) {
  const cual = paleta.shared || paleta.pallet === 0 ? "Sobrante" : paleta.pallet != null ? `Paleta ${String(paleta.pallet).padStart(2, "0")}` : "";
  return [paleta.locationId, cual, paleta.documentRef.trim()].filter(Boolean).join(" · ");
}

function llenar(hoja: string, paleta: PlanillaPaleta) {
  const nombre = paleta.allergen ? `${paleta.productName} · ALÉRGENO` : paleta.productName;
  const recibida = serieExcel(paleta.receivedAt);
  const vence = serieExcel(paleta.expiresAt);
  let next = hoja;
  next = celda(next, "F7", paleta.productCode);
  next = celda(next, "C11", nombre);
  next = celda(next, "E15", paleta.lotId);
  for (const ref of ["F15", "G15", "H15", "J15", "E20", "F20", "G20", "H20", "J20", "B57"]) next = celda(next, ref, "");
  next = celda(next, "C22", "REFERENCIA :");
  next = celda(next, "E22", referencia(paleta));
  next = celda(next, "H25", Math.round(paleta.weightPerUnit * 1000) / 1000);
  next = celda(next, "H27", paleta.units);
  next = valorCache(next, "G30", Math.round(paleta.units * paleta.weightPerUnit * 1000) / 1000);
  next = celda(next, "F37", paleta.measure === "m" ? "" : "X");
  next = celda(next, "H37", paleta.measure === "m" ? "X" : "");
  if (recibida != null) next = celda(next, "C43", recibida);
  if (vence != null) next = celda(next, "C57", vence);
  return next;
}

function encoger(estilos: string, indice: number) {
  const bloque = estilos.match(/<cellXfs\b([^>]*)>([\s\S]*?)<\/cellXfs>/);
  if (!bloque) return estilos;
  const xfs = [...bloque[2].matchAll(/<xf\b[^>]*(?:\/>|>[\s\S]*?<\/xf>)/g)].map((item) => item[0]);
  const xf = xfs[indice];
  if (!xf || xf.includes("shrinkToFit")) return estilos;
  xfs[indice] = xf.includes("<alignment")
    ? xf.replace("<alignment", '<alignment shrinkToFit="1"')
    : xf.replace("</xf>", '<alignment shrinkToFit="1" horizontal="center" vertical="center"/></xf>');
  return estilos.replace(bloque[0], `<cellXfs${bloque[1]}>${xfs.join("")}</cellXfs>`);
}

function pixeles(ancho: number) {
  const digito = 8;
  return Math.trunc(((256 * ancho + Math.trunc(128 / digito)) / 256) * digito);
}

function anchos(hoja: string) {
  const widths = Array(17).fill(11);
  for (const col of hoja.matchAll(/<col\b([^>]*)\/>/g)) {
    const min = Number(col[1].match(/min="(\d+)"/)?.[1] ?? 0);
    const max = Number(col[1].match(/max="(\d+)"/)?.[1] ?? 0);
    const width = Number(col[1].match(/width="([^"]+)"/)?.[1] ?? 11);
    for (let index = min; index <= max && index <= widths.length; index += 1) widths[index - 1] = width;
  }
  return widths;
}

function altoFila(hoja: string) {
  const base = Number(hoja.match(/defaultRowHeight="([^"]+)"/)?.[1] ?? 15);
  const heights = new Map<number, number>();
  for (const row of hoja.matchAll(/<row\b([^>]*)>/g)) {
    const number = Number(row[1].match(/\br="(\d+)"/)?.[1] ?? 0);
    const height = row[1].match(/\bht="([^"]+)"/)?.[1];
    if (number) heights.set(number, height ? Number(height) : base);
  }
  return (row: number) => heights.get(row) ?? base;
}

function inicioColumnas(widths: number[]) {
  const starts = [0];
  for (const width of widths) starts.push(starts[starts.length - 1] + pixeles(width) * EMU_POR_PIXEL);
  return starts;
}

function inicioFila(alto: (row: number) => number, row: number) {
  let points = 0;
  for (let actual = 1; actual < row; actual += 1) points += alto(actual);
  return points * EMU_POR_PUNTO;
}

function ancla(inicio: number[], emu: number) {
  let index = 0;
  while (index < inicio.length - 2 && emu >= inicio[index + 1]) index += 1;
  return { index, off: Math.max(0, Math.round(emu - inicio[index])) };
}

function anclaFilas(alto: (row: number) => number, hasta: number) {
  const starts = [0];
  for (let row = 1; row <= hasta; row += 1) starts.push(inicioFila(alto, row + 1));
  return starts;
}

function qrEnLote(hoja: string, lote: string) {
  const columnas = inicioColumnas(anchos(hoja));
  const alto = altoFila(hoja);
  const filas = anclaFilas(alto, 21);
  const izquierda = columnas[4];
  const derecha = columnas[10];
  const arriba = filas[14];
  const abajo = filas[20];
  const borde = Math.round(0.2 * EMU_POR_PULGADA);
  const hueco = Math.round(0.25 * EMU_POR_PULGADA);
  const texto = Math.round(lote.length * 100 * 0.62 * EMU_POR_PUNTO);
  const libre = Math.floor((derecha - izquierda - texto) / 2) - hueco - borde;
  const altoCaja = abajo - arriba - borde * 2;
  const deseado = Math.round(3.3 * EMU_POR_PULGADA);
  const size = Math.max(0, Math.min(deseado, libre, altoCaja));
  const x = derecha - borde - size;
  const y = arriba + Math.max(borde, Math.round((abajo - arriba - size) / 2));
  const desdeX = ancla(columnas, x);
  const hastaX = ancla(columnas, x + size);
  const desdeY = ancla(filas, y);
  const hastaY = ancla(filas, y + size);
  return { x, y, size, desdeX, hastaX, desdeY, hastaY };
}

function dibujoConQr(dibujo: string, qr: ReturnType<typeof qrEnLote>) {
  const anclaQr = `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${qr.desdeX.index}</xdr:col><xdr:colOff>${qr.desdeX.off}</xdr:colOff><xdr:row>${qr.desdeY.index}</xdr:row><xdr:rowOff>${qr.desdeY.off}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${qr.hastaX.index}</xdr:col><xdr:colOff>${qr.hastaX.off}</xdr:colOff><xdr:row>${qr.hastaY.index}</xdr:row><xdr:rowOff>${qr.hastaY.off}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="4" name="QR paleta"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="${Math.round(qr.x)}" y="${Math.round(qr.y)}"/><a:ext cx="${qr.size}" cy="${qr.size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`;
  return dibujo.replace("</xdr:wsDr>", `${anclaQr}</xdr:wsDr>`);
}

function nombreHoja(paleta: PlanillaPaleta, usados: Set<string>) {
  const cual = paleta.shared || paleta.pallet === 0 ? "SOB" : paleta.pallet != null ? `P${String(paleta.pallet).padStart(2, "0")}` : "P";
  const base = `${cual} ${paleta.locationId}`.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Paleta";
  let nombre = base;
  let extra = 2;
  while (usados.has(nombre)) {
    const sufijo = ` ${extra}`;
    nombre = `${base.slice(0, 31 - sufijo.length)}${sufijo}`;
    extra += 1;
  }
  usados.add(nombre);
  return nombre;
}

function relacionesHoja(indice: number) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/paleta${indice}.xml"/><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/printerSettings" Target="../printerSettings/printerSettings1.bin"/></Relationships>`;
}

function relacionesDibujo(indice: number) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/qr-${indice}.png"/></Relationships>`;
}

export async function planillaDeRecepcion(paletas: PlanillaPaleta[]) {
  if (!paletas.length) throw new Error("No hay paletas para la planilla.");
  const paquete = unzipSync(fs.readFileSync(PLANTILLA));
  const original = strFromU8(paquete["xl/worksheets/sheet1.xml"]);
  const dibujo = strFromU8(paquete["xl/drawings/drawing2.xml"]);
  const pagina = original.match(/<pageSetup[\s\S]*?\/>/)?.[0] ?? "";
  const columnas = original.match(/<cols>[\s\S]*?<\/cols>/)?.[0] ?? "";
  const margenes = original.match(/<pageMargins[^/]*\/>/)?.[0] ?? "";
  let estilos = strFromU8(paquete["xl/styles.xml"]);
  estilos = encoger(estilos, 58);
  estilos = encoger(estilos, 83);
  estilos = encoger(estilos, 101);
  const usados = new Set<string>();
  const hojas = await Promise.all(
    paletas.map(async (paleta, index) => {
      const nombre = nombreHoja(paleta, usados);
      const hoja = llenar(original, paleta);
      if (!hoja.includes(pagina) || !hoja.includes(columnas) || !hoja.includes(margenes)) {
        throw new Error("La planilla cambió el tamaño de impresión.");
      }
      const qr = qrEnLote(hoja, paleta.lotId);
      const png = await QRCode.toBuffer(lotQrPayload(paleta.lotId, paleta.locationId, paleta.shared ? 0 : paleta.pallet), {
        type: "png",
        margin: 1,
        width: 480,
        errorCorrectionLevel: "M",
      });
      return { nombre, hoja, dibujo: dibujoConQr(dibujo, qr), png, indice: index + 1 };
    }),
  );
  delete paquete["xl/worksheets/sheet1.xml"];
  delete paquete["xl/worksheets/_rels/sheet1.xml.rels"];
  delete paquete["xl/drawings/drawing2.xml"];
  delete paquete["xl/drawings/_rels/drawing2.xml.rels"];
  delete paquete["xl/calcChain.xml"];
  for (const hoja of hojas) {
    paquete[`xl/worksheets/paleta${hoja.indice}.xml`] = strToU8(hoja.hoja);
    paquete[`xl/worksheets/_rels/paleta${hoja.indice}.xml.rels`] = strToU8(relacionesHoja(hoja.indice));
    paquete[`xl/drawings/paleta${hoja.indice}.xml`] = strToU8(hoja.dibujo);
    paquete[`xl/drawings/_rels/paleta${hoja.indice}.xml.rels`] = strToU8(relacionesDibujo(hoja.indice));
    paquete[`xl/media/qr-${hoja.indice}.png`] = new Uint8Array(pngDe(hoja.png));
  }
  paquete["xl/styles.xml"] = strToU8(estilos);
  paquete["xl/workbook.xml"] = strToU8(libro(strFromU8(paquete["xl/workbook.xml"]), hojas.map((hoja) => hoja.nombre)));
  paquete["xl/_rels/workbook.xml.rels"] = strToU8(relacionesLibro(hojas.length));
  paquete["[Content_Types].xml"] = strToU8(tipos(strFromU8(paquete["[Content_Types].xml"]), hojas.length));
  const ordenado: Record<string, Uint8Array> = {};
  ordenado["[Content_Types].xml"] = paquete["[Content_Types].xml"];
  for (const [nombre, dato] of Object.entries(paquete)) {
    if (nombre !== "[Content_Types].xml") ordenado[nombre] = dato;
  }
  return zipSync(ordenado, { level: 6 });
}

function pngDe(buffer: Buffer) {
  return buffer;
}

function libro(xmlLibro: string, nombres: string[]) {
  const sheets = nombres
    .map((nombre, index) => `<sheet name="${xml(nombre)}" sheetId="${20 + index}" r:id="rId${10 + index}"/>`)
    .join("");
  const areas = nombres
    .map((nombre, index) => `<definedName name="_xlnm.Print_Area" localSheetId="${index + 1}">'${nombre.replace(/'/g, "''")}'!$A$1:$L$77</definedName>`)
    .join("");
  return xmlLibro
    .replace(/<sheets>[\s\S]*?<\/sheets>/, `<sheets><sheet name="Gráfico1" sheetId="13" r:id="rId1"/>${sheets}<sheet name="M-NUEVOS" sheetId="12" state="hidden" r:id="rId3"/></sheets>`)
    .replace(
      /<definedNames>[\s\S]*?<\/definedNames>/,
      `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="${1 + nombres.length}" hidden="1">'M-NUEVOS'!$A$4:$B$341</definedName>${areas}</definedNames>`,
    )
    .replace("<calcPr", '<calcPr fullCalcOnLoad="1"');
}

function relacionesLibro(cantidad: number) {
  const hojas = Array.from({ length: cantidad }, (_, index) => {
    return `<Relationship Id="rId${10 + index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/paleta${index + 1}.xml"/>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" Target="chartsheets/sheet1.xml"/>${hojas}<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
}

function tipos(xmlTipos: string, cantidad: number) {
  const sinOriginal = xmlTipos
    .replace(/<Override PartName="\/xl\/worksheets\/sheet1\.xml"[^/]*\/>/, "")
    .replace(/<Override PartName="\/xl\/drawings\/drawing2\.xml"[^/]*\/>/, "")
    .replace(/<Override PartName="\/xl\/calcChain\.xml"[^/]*\/>/, "");
  const extras = Array.from({ length: cantidad }, (_, index) => {
    const n = index + 1;
    return `<Override PartName="/xl/worksheets/paleta${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/paleta${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`;
  }).join("");
  return sinOriginal.replace("</Types>", `${extras}</Types>`);
}
