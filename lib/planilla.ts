import fs from "node:fs";
import path from "node:path";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import QRCode from "qrcode";
import { cifrasPaleta } from "./format";
import { lotQrPayload } from "./qr";
import { sinVencimiento } from "./dates";
import { esPasillo, etiquetaPasillo } from "./warehouse";
import type { Measure } from "./types";

export type PlanillaPaleta = {
  lotId: string;
  loteVisible?: string;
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
  proveedor?: string;
  composicion?: string;
  qr?: string;
};

const PLANTILLA = path.join(process.cwd(), "plantillas", "22-LIF-018.xlsx");
const EMU_POR_PULGADA = 914400;
const EMU_POR_PIXEL = 9525;
const EMU_POR_PUNTO = 12700;

function xml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function estilo(hoja: string, ref: string, indice: number) {
  const encontrado = hoja.match(new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`));
  if (!encontrado) throw new Error(`La planilla no tiene la celda ${ref}.`);
  const attrs = encontrado[1];
  const nuevo = /\ss="\d+"/.test(attrs) ? attrs.replace(/\ss="\d+"/, ` s="${indice}"`) : `${attrs} s="${indice}"`;
  return hoja.replace(encontrado[0], encontrado[0].replace(attrs, nuevo));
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

function lugar(id: string) {
  return esPasillo(id) ? etiquetaPasillo(id) : id;
}

function referencia(paleta: PlanillaPaleta) {
  const cual = paleta.shared || paleta.pallet === 0 ? "Sobrante" : paleta.pallet != null ? `Paleta ${cifrasPaleta(paleta.pallet)}` : "";
  return [lugar(paleta.locationId), cual, paleta.composicion?.trim() ?? "", paleta.documentRef.trim()].filter(Boolean).join(" · ");
}

function marcaDe(paleta: PlanillaPaleta) {
  const sitio = lugar(paleta.locationId);
  if (paleta.shared || paleta.pallet === 0) return [sitio, "Sobrante"].filter(Boolean);
  if (paleta.pallet == null) return [sitio].filter(Boolean);
  const numero = cifrasPaleta(paleta.pallet);
  if (numero.length >= 5) return [sitio, "Paleta", numero].filter(Boolean);
  return [sitio, `Paleta ${numero}`].filter(Boolean);
}

function llenar(hoja: string, paleta: PlanillaPaleta, prueba: boolean) {
  const nombre = paleta.productName;
  const recibida = serieExcel(paleta.receivedAt);
  const vence = serieExcel(paleta.expiresAt);
  let next = hoja;
  next = celda(next, "F7", paleta.productCode);
  next = celda(next, "C11", nombre);
  next = celda(next, "E15", paleta.loteVisible ?? paleta.lotId);
  for (const ref of ["F15", "G15", "H15", "J15", "E20", "F20", "G20", "H20", "J20", "B57"]) next = celda(next, ref, "");
  if (prueba) next = celda(next, "E22", paleta.proveedor?.trim() ?? "");
  else {
    next = celda(next, "C22", "REFERENCIA :");
    next = celda(next, "E22", referencia(paleta));
  }
  const medida = paleta.measure ?? "kg";
  next = celda(next, "C25", `CANT. ${medida === "m" ? "MTS" : medida === "u" ? "UND" : "KGS"} POR BULTOS/PQTES:`);
  next = celda(next, "H25", Math.round(paleta.weightPerUnit * 1000) / 1000);
  next = celda(next, "H27", paleta.units);
  next = valorCache(next, "G30", Math.round(paleta.units * paleta.weightPerUnit * 1000) / 1000);
  for (const ref of ["F37", "H37", "J37"]) next = celda(next, ref, "");
  const amarillo = medida === "kg" ? 126 : 77;
  const amarilloBajo = medida === "kg" ? 127 : 77;
  const amarilloM = medida === "m" ? 126 : 77;
  const amarilloMBajo = medida === "m" ? 127 : 77;
  const amarilloU = medida === "u" ? 126 : 77;
  const amarilloUBajo = medida === "u" ? 127 : 77;
  next = estilo(next, "E37", amarillo);
  next = estilo(next, "E38", amarilloBajo);
  next = estilo(next, "G37", amarilloM);
  next = estilo(next, "G38", amarilloMBajo);
  next = estilo(next, "I37", amarilloU);
  next = estilo(next, "I38", amarilloUBajo);
  if (recibida != null) next = celda(next, "C43", recibida);
  if (sinVencimiento(paleta.expiresAt)) next = celda(next, "C57", "N/A");
  else if (vence != null) next = celda(next, "C57", vence);
  return next;
}

function encoger(estilos: string, indice: number) {
  const bloque = estilos.match(/<cellXfs\b([^>]*)>([\s\S]*?)<\/cellXfs>/);
  if (!bloque) return estilos;
  const xfs = [...bloque[2].matchAll(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g)].map((item) => item[0]);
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

function qrEnCantidades(hoja: string, conMarca: boolean) {
  const columnas = inicioColumnas(anchos(hoja));
  const alto = altoFila(hoja);
  const filas = anclaFilas(alto, 29);
  const izquierda = columnas[8];
  const derecha = columnas[10];
  const arriba = filas[24];
  const abajo = filas[28];
  const borde = Math.round(0.08 * EMU_POR_PULGADA);
  const hueco = Math.round(0.06 * EMU_POR_PULGADA);
  const ancho = Math.max(0, derecha - izquierda - borde * 2);
  const altoCaja = Math.max(0, abajo - arriba - borde * 2);
  let size = Math.min(ancho, altoCaja);
  if (conMarca) {
    const puntosAlto = ((altoCaja * 0.56) / EMU_POR_PUNTO) * 0.8;
    const anchoMarca = Math.round(puntosAlto * 5 * 0.62 * EMU_POR_PUNTO);
    const sizeMinimo = Math.round(1.5 * EMU_POR_PULGADA);
    size = Math.min(size, Math.max(sizeMinimo, ancho - hueco - anchoMarca));
  }
  const x = conMarca ? izquierda + borde : izquierda + borde + Math.round((ancho - size) / 2);
  const y = arriba + borde + Math.round((altoCaja - size) / 2);
  const textoX = x + size + hueco;
  const texto = conMarca
    ? {
        x: textoX,
        y: arriba + borde,
        ancho: Math.max(0, derecha - borde - textoX),
        alto: altoCaja,
        desdeX: ancla(columnas, textoX),
        hastaX: ancla(columnas, derecha - borde),
        desdeY: ancla(filas, arriba + borde),
        hastaY: ancla(filas, abajo - borde),
      }
    : undefined;
  const desdeX = ancla(columnas, x);
  const hastaX = ancla(columnas, x + size);
  const desdeY = ancla(filas, y);
  const hastaY = ancla(filas, y + size);
  return { x, y, size, desdeX, hastaX, desdeY, hastaY, texto };
}

function dibujoConQr(dibujo: string, qr: ReturnType<typeof qrEnCantidades>, lineas: string[]) {
  const anclaQr = `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${qr.desdeX.index}</xdr:col><xdr:colOff>${qr.desdeX.off}</xdr:colOff><xdr:row>${qr.desdeY.index}</xdr:row><xdr:rowOff>${qr.desdeY.off}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${qr.hastaX.index}</xdr:col><xdr:colOff>${qr.hastaX.off}</xdr:colOff><xdr:row>${qr.hastaY.index}</xdr:row><xdr:rowOff>${qr.hastaY.off}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="4" name="QR paleta"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="${Math.round(qr.x)}" y="${Math.round(qr.y)}"/><a:ext cx="${qr.size}" cy="${qr.size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`;
  const marca = qr.texto
    ? `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${qr.texto.desdeX.index}</xdr:col><xdr:colOff>${qr.texto.desdeX.off}</xdr:colOff><xdr:row>${qr.texto.desdeY.index}</xdr:row><xdr:rowOff>${qr.texto.desdeY.off}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${qr.texto.hastaX.index}</xdr:col><xdr:colOff>${qr.texto.hastaX.off}</xdr:colOff><xdr:row>${qr.texto.hastaY.index}</xdr:row><xdr:rowOff>${qr.texto.hastaY.off}</xdr:rowOff></xdr:to><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="5" name="Ubicacion paleta"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="${Math.round(qr.texto.x)}" y="${Math.round(qr.texto.y)}"/><a:ext cx="${Math.round(qr.texto.ancho)}" cy="${Math.round(qr.texto.alto)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></xdr:spPr><xdr:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:lstStyle/>${lineas
        .map((linea, index) => {
          const ubicacion = qr.texto!.alto * 0.56;
          const altoLinea = index === 0 ? ubicacion : (qr.texto!.alto - ubicacion) / Math.max(lineas.length - 1, 1);
          const factor = Math.max(linea.length, 1) * (index === 0 ? 0.62 : 0.55);
          const porAncho = qr.texto!.ancho / EMU_POR_PUNTO / factor;
          const porAlto = (altoLinea / EMU_POR_PUNTO) * 0.8;
          const puntos = Math.max(36, Math.min(porAncho, porAlto, 200));
          return `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="es-VE" sz="${Math.round(puntos) * 100}" b="1"><a:solidFill><a:srgbClr val="071422"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t>${xml(linea)}</a:t></a:r></a:p>`;
        })
        .join("")}</xdr:txBody></xdr:sp><xdr:clientData/></xdr:twoCellAnchor>`
    : "";
  return dibujo.replace("</xdr:wsDr>", `${anclaQr}${marca}</xdr:wsDr>`);
}

function nombreHoja(paleta: PlanillaPaleta, usados: Set<string>) {
  const cual = paleta.shared || paleta.pallet === 0 ? "SOB" : paleta.pallet != null ? `P${cifrasPaleta(paleta.pallet)}` : "P";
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

function anclaCaja(columnas: number[], filas: number[], x: number, y: number, ancho: number, alto: number) {
  return {
    x,
    y,
    ancho,
    alto,
    desdeX: ancla(columnas, x),
    hastaX: ancla(columnas, x + ancho),
    desdeY: ancla(filas, y),
    hastaY: ancla(filas, y + alto),
  };
}

function formaTexto(
  columnas: number[],
  filas: number[],
  caja: { x: number; y: number; ancho: number; alto: number },
  id: number,
  nombre: string,
  lineas: string[],
  tamano: number,
  borde: boolean,
) {
  const anclada = anclaCaja(columnas, filas, caja.x, caja.y, caja.ancho, caja.alto);
  const parrafos = lineas
    .map(
      (linea) =>
        `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="es-VE" sz="${tamano}" b="1"><a:solidFill><a:srgbClr val="071422"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr><a:t xml:space="preserve">${xml(linea)}</a:t></a:r></a:p>`,
    )
    .join("");
  const contorno = borde
    ? `<a:ln w="57150"><a:solidFill><a:srgbClr val="071422"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${anclada.desdeX.index}</xdr:col><xdr:colOff>${anclada.desdeX.off}</xdr:colOff><xdr:row>${anclada.desdeY.index}</xdr:row><xdr:rowOff>${anclada.desdeY.off}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${anclada.hastaX.index}</xdr:col><xdr:colOff>${anclada.hastaX.off}</xdr:colOff><xdr:row>${anclada.hastaY.index}</xdr:row><xdr:rowOff>${anclada.hastaY.off}</xdr:rowOff></xdr:to><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${nombre}"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="${Math.round(caja.x)}" y="${Math.round(caja.y)}"/><a:ext cx="${Math.round(caja.ancho)}" cy="${Math.round(caja.alto)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/>${contorno}</xdr:spPr><xdr:txBody><a:bodyPr wrap="square" lIns="20000" tIns="0" rIns="20000" bIns="0" anchor="ctr"/><a:lstStyle/>${parrafos}</xdr:txBody></xdr:sp><xdr:clientData/></xdr:twoCellAnchor>`;
}

function dibujoConAlergeno(dibujo: string, hoja: string, alergeno: boolean) {
  const columnas = inicioColumnas(anchos(hoja));
  const filas = anclaFilas(altoFila(hoja), 40);
  const izquierda = columnas[2];
  const derecha = columnas[6];
  const arriba = filas[29];
  const limite = filas[36];
  const ancho = derecha - izquierda;
  const pt = (puntos: number) => Math.round(puntos * EMU_POR_PUNTO);
  const si = alergeno ? "X  Sí" : "Sí";
  const no = alergeno ? "No" : "X  No";
  const yPalabra = arriba + pt(4);
  const altoPalabra = pt(108);
  const yCaja = yPalabra + altoPalabra + pt(6);
  const altoCaja = pt(86);
  const yTotal = yCaja + altoCaja + pt(4);
  const altoTotal = Math.max(pt(190), limite - pt(6) - yTotal);
  const anchoPalabra = Math.min(ancho - pt(8), pt(620));
  const anchoCaja = pt(230);
  const separacion = pt(16);
  const xPalabra = izquierda + Math.round((ancho - anchoPalabra) / 2);
  const xSi = izquierda + Math.round((ancho - (anchoCaja * 2 + separacion)) / 2);
  const anchoTotal = pt(760);
  const xTotal = izquierda;
  const formas = [
    formaTexto(columnas, filas, { x: xPalabra, y: yPalabra, ancho: anchoPalabra, alto: altoPalabra }, 6, "Alergeno", ["Alérgeno"], 10000, false),
    formaTexto(columnas, filas, { x: xSi, y: yCaja, ancho: anchoCaja, alto: altoCaja }, 7, "Alergeno si", [si], 7200, true),
    formaTexto(columnas, filas, { x: xSi + anchoCaja + separacion, y: yCaja, ancho: anchoCaja, alto: altoCaja }, 8, "Alergeno no", [no], 7200, true),
    formaTexto(columnas, filas, { x: xTotal, y: yTotal, ancho: anchoTotal, alto: altoTotal }, 9, "Total", ["TOTAL :"], 20000, false),
  ];
  return dibujo.replace("</xdr:wsDr>", `${formas.join("")}</xdr:wsDr>`);
}

export async function planillaDeRecepcion(paletas: PlanillaPaleta[], _opciones?: { prueba?: boolean; pruebaAlergeno?: boolean }) {
  if (!paletas.length) throw new Error("No hay paletas para la planilla.");
  void _opciones;
  const prueba = true;
  const pruebaAlergeno = true;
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
      const hoja = pruebaAlergeno ? celda(llenar(original, paleta, prueba), "C30", "") : llenar(original, paleta, prueba);
      if (!hoja.includes(pagina) || !hoja.includes(columnas) || !hoja.includes(margenes)) {
        throw new Error("La planilla cambió el tamaño de impresión.");
      }
      const qr = qrEnCantidades(hoja, prueba);
      const png = await QRCode.toBuffer(paleta.qr?.trim() || lotQrPayload(paleta.lotId, paleta.locationId, paleta.shared ? 0 : paleta.pallet), {
        type: "png",
        margin: 1,
        width: 480,
        errorCorrectionLevel: "M",
      });
      const dibujoBase = dibujoConQr(dibujo, qr, prueba ? marcaDe(paleta) : []);
      return { nombre, hoja, dibujo: pruebaAlergeno ? dibujoConAlergeno(dibujoBase, hoja, paleta.allergen === true) : dibujoBase, png, indice: index + 1 };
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
