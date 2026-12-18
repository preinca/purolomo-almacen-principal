import { strFromU8, unzipSync } from "fflate";

const EMU_POR_PIXEL = 9525;
const COLUMNAS = 12;
const FILAS = 77;

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function dec(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#10;/g, "\n").replace(/&amp;/g, "&");
}

function pixeles(ancho: number) {
  const digito = 8;
  return Math.trunc(((256 * ancho + Math.trunc(128 / digito)) / 256) * digito);
}

function columna(letras: string) {
  let n = 0;
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function fechaExcel(serial: number) {
  const fecha = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
  const dia = String(fecha.getUTCDate()).padStart(2, "0");
  const mes = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  return `${dia}/${mes}/${fecha.getUTCFullYear()}`;
}

type Borde = { l: number; r: number; t: number; b: number };
type Estilo = { sz: number; bold: boolean; color: string; h: string; v: string; shrink: boolean; numFmt: number; borde: Borde; fondo: string | null };

function fondoFill(xml: string) {
  if (xml.includes('patternType="none"')) return null;
  const rgb = xml.match(/<fgColor[^>]*rgb="([^"]+)"/)?.[1];
  return rgb ? `#${rgb.slice(-6)}` : null;
}

function estilosDe(xml: string) {
  const formatos = new Map<number, string>();
  for (const fmt of xml.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g)) formatos.set(Number(fmt[1]), fmt[2]);
  const fonts = [...xml.matchAll(/<font\b[^>]*\/>|<font\b[^>]*>[\s\S]*?<\/font>/g)].map((item) => {
    const sz = Number(item[0].match(/<sz[^>]*val="([^"]+)"/)?.[1] ?? 11);
    const rgb = item[0].match(/<color[^>]*rgb="([^"]+)"/)?.[1];
    return { sz, bold: item[0].includes("<b"), color: rgb ? `#${rgb.slice(-6)}` : "#000000" };
  });
  const grosor = (lado: string) => {
    const tag = lado.match(/<(\w+)([^>]*)\/?>/);
    if (!tag || !tag[2].includes("style=")) return 0;
    const style = tag[2].match(/style="([^"]+)"/)?.[1] ?? "";
    if (style === "medium") return 2;
    if (style === "thin" || style === "hair") return 1;
    return style ? 2 : 0;
  };
  const fills = [...xml.matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map((item) => fondoFill(item[1]));
  const borders = [...xml.match(/<borders\b[^>]*>([\s\S]*?)<\/borders>/)?.[1].matchAll(/<border\b[^>]*\/>|<border\b[^>]*>[\s\S]*?<\/border>/g) ?? []].map((item) => ({
    l: grosor(item[0].match(/<left\b[^>]*\/?>/)?.[0] ?? ""),
    r: grosor(item[0].match(/<right\b[^>]*\/?>/)?.[0] ?? ""),
    t: grosor(item[0].match(/<top\b[^>]*\/?>/)?.[0] ?? ""),
    b: grosor(item[0].match(/<bottom\b[^>]*\/?>/)?.[0] ?? ""),
  }));
  const xfs = [...xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1].matchAll(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g) ?? []].map((item) => {
    const xf = item[0];
    const font = fonts[Number(xf.match(/fontId="(\d+)"/)?.[1] ?? 0)] ?? fonts[0];
    const borde = borders[Number(xf.match(/borderId="(\d+)"/)?.[1] ?? 0)] ?? { l: 0, r: 0, t: 0, b: 0 };
    const fillId = Number(xf.match(/fillId="(\d+)"/)?.[1] ?? 0);
    const fondo = (xf.includes('applyFill="1"') || fillId > 0) && fills[fillId] ? fills[fillId] : null;
    return {
      sz: font?.sz ?? 11,
      bold: font?.bold ?? false,
      color: font?.color ?? "#000000",
      h: xf.match(/horizontal="([^"]+)"/)?.[1] ?? "left",
      v: xf.match(/vertical="([^"]+)"/)?.[1] ?? "bottom",
      shrink: xf.includes('shrinkToFit="1"'),
      numFmt: Number(xf.match(/numFmtId="(\d+)"/)?.[1] ?? 0),
      borde,
      fondo,
    } satisfies Estilo;
  });
  return { formatos, xfs };
}

function esFecha(numFmt: number, formatos: Map<number, string>) {
  if ([14, 15, 16, 17, 22].includes(numFmt)) return true;
  const codigo = formatos.get(numFmt) ?? "";
  return /[dy]/i.test(codigo) && !codigo.includes("#");
}

function textoCompartido(xml: string) {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((item) => {
    const partes = [...item[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((texto) => dec(texto[1]));
    return partes.join("") || dec(item[1].replace(/<[^>]+>/g, ""));
  });
}

function medida(hoja: string) {
  const base = Number(hoja.match(/defaultRowHeight="([^"]+)"/)?.[1] ?? 15);
  const anchos = Array(COLUMNAS).fill(11);
  for (const col of hoja.matchAll(/<col\b([^>]*)\/>/g)) {
    const min = Number(col[1].match(/min="(\d+)"/)?.[1] ?? 1);
    const max = Number(col[1].match(/max="(\d+)"/)?.[1] ?? min);
    const width = Number(col[1].match(/width="([^"]+)"/)?.[1] ?? 11);
    for (let index = min; index <= max && index <= COLUMNAS; index += 1) anchos[index - 1] = width;
  }
  const alturas = Array(FILAS).fill(base);
  for (const row of hoja.matchAll(/<row\b([^>]*)>/g)) {
    const number = Number(row[1].match(/\br="(\d+)"/)?.[1] ?? 0);
    const height = row[1].match(/\bht="([^"]+)"/)?.[1];
    if (number >= 1 && number <= FILAS) alturas[number - 1] = height ? Number(height) : base;
  }
  const pxCol = anchos.map((ancho) => pixeles(ancho));
  const pxFila = alturas.map((alto) => (alto * 96) / 72);
  const inicioCol = [0];
  const inicioFila = [0];
  for (const px of pxCol) inicioCol.push(inicioCol[inicioCol.length - 1] + px);
  for (const px of pxFila) inicioFila.push(inicioFila[inicioFila.length - 1] + px);
  return { inicioCol, inicioFila, ancho: inicioCol[COLUMNAS], alto: inicioFila[FILAS] };
}

function caja(medidaHoja: ReturnType<typeof medida>, col: number, fila: number, col2 = col, fila2 = fila) {
  const x = medidaHoja.inicioCol[Math.max(0, Math.min(col, COLUMNAS))];
  const y = medidaHoja.inicioFila[Math.max(0, Math.min(fila, FILAS))];
  const x2 = medidaHoja.inicioCol[Math.max(0, Math.min(col2 + 1, COLUMNAS))];
  const y2 = medidaHoja.inicioFila[Math.max(0, Math.min(fila2 + 1, FILAS))];
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}

function emDe(texto: string, bold: boolean) {
  let em = 0;
  for (const ch of texto) {
    if (ch === " ") em += 0.33;
    else if (/[iltj1.,:;!'|()[\]]/.test(ch)) em += 0.36;
    else if (/[mwMW@%]/.test(ch)) em += 1;
    else if (ch.toUpperCase() !== ch.toLowerCase() && ch === ch.toUpperCase()) em += 0.74;
    else em += 0.58;
  }
  return Math.max(em * (bold ? 0.84 : 0.78), 1);
}

function alinear(estilo: Estilo) {
  const horizontal = estilo.h === "center" ? "center" : estilo.h === "right" ? "flex-end" : "flex-start";
  const vertical = estilo.v === "center" ? "center" : estilo.v === "top" ? "flex-start" : "flex-end";
  return `display:flex;align-items:${vertical};justify-content:${horizontal};text-align:${estilo.h === "center" ? "center" : estilo.h === "right" ? "right" : "left"};`;
}

function htmlDeHoja(hoja: string, dibujo: string, rels: string, paquete: Record<string, Uint8Array>, estilos: ReturnType<typeof estilosDe>, textos: string[], escala: number) {
  const grid = medida(hoja);
  const s = (valor: number) => Math.round(valor * escala * 100) / 100;
  const uniones = new Map<string, { col: number; fila: number; col2: number; fila2: number }>();
  const marco = new Map<string, { col: number; fila: number; col2: number; fila2: number }>();
  const cubiertas = new Set<string>();
  for (const merge of hoja.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)) {
    const col = columna(merge[1]);
    const fila = Number(merge[2]) - 1;
    const col2 = columna(merge[3]);
    const fila2 = Number(merge[4]) - 1;
    if (col >= COLUMNAS || fila >= FILAS) continue;
    const union = { col, fila, col2: Math.min(col2, COLUMNAS - 1), fila2: Math.min(fila2, FILAS - 1) };
    uniones.set(`${col},${fila}`, union);
    for (let y = fila; y <= union.fila2; y += 1) {
      for (let x = col; x <= union.col2; x += 1) {
        marco.set(`${x},${y}`, union);
        if (x !== col || y !== fila) cubiertas.add(`${x},${y}`);
      }
    }
  }
  const lineas: string[] = [];
  const fondos: string[] = [];
  const letras: string[] = [];
  const vacio: Estilo = { sz: 11, bold: false, color: "#000", h: "left", v: "bottom", shrink: false, numFmt: 0, borde: { l: 0, r: 0, t: 0, b: 0 }, fondo: null };
  for (const celda of hoja.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const col = columna(celda[1]);
    const fila = Number(celda[2]) - 1;
    if (col >= COLUMNAS || fila >= FILAS || fila < 0) continue;
    const estilo = estilos.xfs[Number(celda[3].match(/\ss="(\d+)"/)?.[1] ?? 0)] ?? vacio;
    const rect = caja(grid, col, fila);
    const borde = estilo.borde;
    const grupo = marco.get(`${col},${fila}`);
    const trazo = (grueso: number, x: number, y: number, w: number, h: number, vertical: boolean) => {
      if (grueso <= 0 || w <= 0 || h <= 0) return;
      const ancho = vertical ? Math.max(1, s(w)) : s(w);
      const alto = vertical ? s(h) : Math.max(1, s(h));
      lineas.push(`<div style="position:absolute;left:${s(x)}px;top:${s(y)}px;width:${ancho}px;height:${alto}px;background:#000"></div>`);
    };
    if (!grupo || col === grupo.col) trazo(borde.l, rect.x, rect.y, borde.l, rect.h, true);
    if (!grupo || col === grupo.col2) trazo(borde.r, rect.x + rect.w - borde.r, rect.y, borde.r, rect.h, true);
    if (!grupo || fila === grupo.fila) trazo(borde.t, rect.x, rect.y, rect.w, borde.t, false);
    if (!grupo || fila === grupo.fila2) trazo(borde.b, rect.x, rect.y + rect.h - borde.b, rect.w, borde.b, false);
    if (cubiertas.has(`${col},${fila}`)) continue;
    const unionFondo = uniones.get(`${col},${fila}`);
    if (estilo.fondo) {
      const areaFondo = unionFondo ? caja(grid, unionFondo.col, unionFondo.fila, unionFondo.col2, unionFondo.fila2) : rect;
      fondos.push(
        `<div style="position:absolute;left:${s(areaFondo.x)}px;top:${s(areaFondo.y)}px;width:${s(areaFondo.w)}px;height:${s(areaFondo.h)}px;background:${estilo.fondo}"></div>`,
      );
    }
    const tipo = celda[3].match(/\bt="([^"]+)"/)?.[1] ?? "";
    const crudo = celda[4] ?? "";
    let texto = "";
    if (tipo === "inlineStr") texto = [...crudo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((item) => dec(item[1])).join("");
    else if (tipo === "s") texto = textos[Number(crudo.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? -1)] ?? "";
    else {
      const valor = crudo.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
      if (valor) {
        const numero = Number(valor);
        texto = esFecha(estilo.numFmt, estilos.formatos) && Number.isFinite(numero) ? fechaExcel(numero) : Number.isInteger(numero) ? String(numero) : valor;
      }
    }
    if (!texto) continue;
    const union = uniones.get(`${col},${fila}`);
    const area = union ? caja(grid, union.col, union.fila, union.col2, union.fila2) : rect;
    const altoPt = (area.h * 72) / 96;
    const anchoPt = (area.w * 72) / 96;
    let puntos = estilo.sz;
    if (estilo.shrink) {
      const porAncho = (anchoPt * 0.94) / emDe(texto, estilo.bold);
      const porAlto = altoPt / 1.05;
      puntos = Math.min(puntos, porAncho, porAlto);
    }
    const px = s((puntos * 96) / 72);
    const etiquetaCantidad = (fila === 24 || fila === 26) && col === 2 && texto.startsWith("CANT.");
    const sangria = etiquetaCantidad ? s(12) : 0;
    letras.push(
      `<div style="position:absolute;left:${s(area.x)}px;top:${s(area.y)}px;width:${s(area.w)}px;height:${s(area.h)}px;${alinear(estilo)}box-sizing:border-box;padding-left:${sangria}px;font-family:Calibri,sans-serif;font-size:${Math.max(px, 1)}px;font-weight:${estilo.bold ? 700 : 400};color:${estilo.color};line-height:1.05;white-space:nowrap">${esc(texto)}</div>`,
    );
  }
  const relaciones = new Map<string, string>();
  for (const rel of rels.matchAll(/Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    const destino = rel[2].replace(/^\.\.\//, "xl/");
    relaciones.set(rel[1], destino);
  }
  const dibujos: string[] = [];
  for (const ancla of dibujo.matchAll(/<xdr:twoCellAnchor[\s\S]*?<\/xdr:twoCellAnchor>/g)) {
    const bloque = ancla[0];
    const coords = (etiqueta: string) => {
      const parte = bloque.match(new RegExp(`<xdr:${etiqueta}>[\\s\\S]*?<\\/xdr:${etiqueta}>`))?.[0] ?? "";
      return {
        col: Number(parte.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1] ?? 0),
        off: Number(parte.match(/<xdr:colOff>(\d+)<\/xdr:colOff>/)?.[1] ?? 0),
        fila: Number(parte.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1] ?? 0),
        filaOff: Number(parte.match(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/)?.[1] ?? 0),
      };
    };
    const desde = coords("from");
    const hasta = coords("to");
    const x = s((grid.inicioCol[desde.col] ?? grid.ancho) + desde.off / EMU_POR_PIXEL);
    const y = s((grid.inicioFila[desde.fila] ?? grid.alto) + desde.filaOff / EMU_POR_PIXEL);
    const x2 = s((grid.inicioCol[hasta.col] ?? grid.ancho) + hasta.off / EMU_POR_PIXEL);
    const y2 = s((grid.inicioFila[hasta.fila] ?? grid.alto) + hasta.filaOff / EMU_POR_PIXEL);
    const w = Math.max(0, x2 - x);
    const h = Math.max(0, y2 - y);
    const imagen = bloque.match(/r:embed="([^"]+)"/)?.[1];
    if (imagen) {
      const ruta = relaciones.get(imagen);
      const dato = ruta ? paquete[ruta] : undefined;
      if (dato) dibujos.push(`<img alt="" src="data:image/png;base64,${Buffer.from(dato).toString("base64")}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px"/>`);
      continue;
    }
    const parrafos = [...bloque.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)].map((parrafo) => {
      const linea = [...parrafo[0].matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((item) => dec(item[1])).join("");
      const sz = Number(parrafo[0].match(/\bsz="(\d+)"/)?.[1] ?? 1100) / 100;
      const color = parrafo[0].match(/<a:srgbClr val="([^"]+)"/)?.[1] ?? "000000";
      return { linea, px: s((sz * 96) / 72), color: `#${color}` };
    });
    if (!parrafos.some((parrafo) => parrafo.linea)) continue;
    const visibles = parrafos.filter((parrafo) => parrafo.linea);
    const altoLinea = h / Math.max(visibles.length, 1);
    const esUbicacion = bloque.includes('name="Ubicacion paleta"');
    const borde = bloque.match(/<a:ln\b([^>]*)>/)?.[1].includes("w=") ? 1 : 0;
    const contenido = visibles
      .map((parrafo, index) => {
        const cupo = esUbicacion && visibles.length > 1 ? (index === 0 ? h * 0.56 : (h * 0.44) / (visibles.length - 1)) : altoLinea;
        const anchoTexto = Math.max(parrafo.linea.length * (esUbicacion && index === 0 ? 0.62 : 0.55), 1);
        const px = Math.max(1, Math.min(parrafo.px, cupo * 0.92, w / anchoTexto));
        return `<div style="font-size:${px}px;color:${parrafo.color};font-weight:700;line-height:1.05">${esc(parrafo.linea)}</div>`;
      })
      .join("");
    dibujos.push(
      `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:Calibri,sans-serif;${borde ? `border:${borde}px solid #071422;box-sizing:border-box;` : ""}">${contenido}</div>`,
    );
  }
  return { ancho: s(grid.ancho), alto: s(grid.alto), cuerpo: `${fondos.join("")}${lineas.join("")}${letras.join("")}${dibujos.join("")}` };
}

export function htmlDePlanilla(archivo: Uint8Array) {
  const paquete = unzipSync(archivo);
  const estilos = estilosDe(strFromU8(paquete["xl/styles.xml"]));
  const textos = textoCompartido(strFromU8(paquete["xl/sharedStrings.xml"] ?? new Uint8Array()));
  const cartaAncho = 7.8 * 96;
  const cartaAlto = 10.2 * 96;
  const paginas: string[] = [];
  for (let indice = 1; paquete[`xl/worksheets/paleta${indice}.xml`]; indice += 1) {
    const hoja = strFromU8(paquete[`xl/worksheets/paleta${indice}.xml`]);
    const dibujo = strFromU8(paquete[`xl/drawings/paleta${indice}.xml`] ?? new Uint8Array());
    const rels = strFromU8(paquete[`xl/drawings/_rels/paleta${indice}.xml.rels`] ?? new Uint8Array());
    const grid = medida(hoja);
    const escala = Math.min(cartaAncho / grid.ancho, cartaAlto / grid.alto) * 0.995;
    const pagina = htmlDeHoja(hoja, dibujo, rels, paquete, estilos, textos, escala);
    const x = Math.max(0, Math.round(((cartaAncho - pagina.ancho) / 2) * 100) / 100);
    const y = Math.max(0, Math.round(((cartaAlto - pagina.alto) / 2) * 100) / 100);
    paginas.push(
      `<section class="pagina"><div class="hoja" style="width:${pagina.ancho}px;height:${pagina.alto}px;left:${x}px;top:${y}px">${pagina.cuerpo}</div></section>`,
    );
  }
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title></title><style>
@page{size:letter portrait;margin:0.35in}
@page{@top-left{content:""}@top-center{content:""}@top-right{content:""}@bottom-left{content:""}@bottom-center{content:""}@bottom-right{content:""}}
html,body{margin:0;padding:0;background:#fff}
.pagina{position:relative;width:7.8in;height:10.2in;overflow:hidden;break-after:page;page-break-after:always;break-inside:avoid;page-break-inside:avoid}
.pagina,.pagina *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
.pagina:last-child{break-after:auto;page-break-after:auto}
.hoja{position:absolute;background:#fff}
</style></head><body>${paginas.join("")}</body></html>`;
}
