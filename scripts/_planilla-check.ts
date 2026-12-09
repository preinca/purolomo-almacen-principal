import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { planillaDeRecepcion } from "../lib/planilla";
import { htmlDePlanilla } from "../lib/planilla-html";

async function main() {
const archivo = await planillaDeRecepcion([
  {
    lotId: "LT-2026-019",
    locationId: "14C08",
    pallet: 2,
    productCode: "MPCM01065",
    productName: "Proteina Texturizada de Soya Molida",
    allergen: true,
    units: 50,
    weightPerUnit: 20,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "FAC-123",
    measure: "kg",
  },
  {
    lotId: "LT-2026-019",
    locationId: "01A17",
    pallet: null,
    shared: true,
    productCode: "MECM00189",
    productName: "Cinta de Embalar",
    units: 4,
    weightPerUnit: 12.5,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "",
    measure: "m",
  },
]);
const zip = unzipSync(archivo);
const hoja = strFromU8(zip["xl/worksheets/paleta1.xml"]);
assert.match(hoja, /<pageSetup[^>]*paperSize="9"[^>]*scale="23"/);
assert.match(hoja, /<pageMargins left="0.70866141732283472"/);
assert.match(hoja, /<col min="8" max="8" width="99.42578125"/);
assert.match(hoja, /<row r="20"[^>]*ht="226.5"/);
assert.match(hoja, /dimension ref="A1:Q100"/);
assert.match(hoja, /LT-2026-019/);
assert.match(hoja, /MPCM01065/);
assert.match(hoja, /Proteina Texturizada de Soya Molida/);
assert.equal(hoja.includes("ALÉRGENO"), false);
assert.match(hoja, /<c r="C22"[^>]*t="s"/);
assert.equal(hoja.includes("REFERENCIA"), false);
assert.equal(hoja.includes("14C08 · Paleta"), false);
assert.match(hoja, /<c r="C43"[^>]*>\s*<v>46359<\/v>/);
assert.match(hoja, /<c r="C57"[^>]*>\s*<v>46508<\/v>/);
assert.match(hoja, /<f>H27\*H25<\/f><v>1000<\/v>/);
assert.equal(hoja.includes("7A-020927-1"), false);
assert.equal(hoja.includes("CORPORACION TERRANOVA"), false);
assert.equal(hoja.includes("VLOOKUP"), false);
const dibujo = strFromU8(zip["xl/drawings/paleta1.xml"]);
assert.match(dibujo, /14C08/);
assert.match(dibujo, /Paleta 02/);
assert.match(dibujo, /Alérgeno/);
assert.match(dibujo, /X {2}Sí/);
const ancla = [...dibujo.matchAll(/<xdr:twoCellAnchor[\s\S]*?<\/xdr:twoCellAnchor>/g)].map((item) => item[0]).find((item) => item.includes('name="QR paleta"')) ?? "";
const columnas = [...ancla.matchAll(/<xdr:col>(\d+)<\/xdr:col>/g)].map((item) => Number(item[1]));
const filas = [...ancla.matchAll(/<xdr:row>(\d+)<\/xdr:row>/g)].map((item) => Number(item[1]));
assert.ok(columnas.length === 2 && columnas.every((value) => value >= 8 && value <= 10), columnas.join(","));
assert.ok(filas.length === 2 && filas.every((value) => value >= 24 && value <= 28), filas.join(","));
assert.match(ancla, /r:embed="rId2"/);
const hoja2 = strFromU8(zip["xl/worksheets/paleta2.xml"]);
assert.match(strFromU8(zip["xl/drawings/paleta2.xml"]), /Sobrante/);
assert.match(strFromU8(zip["xl/drawings/paleta2.xml"]), /X {2}No/);
assert.match(hoja, /<c r="E37"[^>]*\ss="126"/);
assert.equal(hoja.includes("<c r=\"F37\" t=\"inlineStr\">"), false);
assert.equal(hoja.includes("<c r=\"H37\" t=\"inlineStr\">"), false);
assert.equal(hoja.includes("<c r=\"J37\" t=\"inlineStr\">"), false);
assert.match(hoja2, /<c r="G37"[^>]*\ss="126"/);
assert.match(hoja2, /<c r="E37"[^>]*\ss="77"/);
assert.equal(hoja2.includes("<c r=\"F37\" t=\"inlineStr\">"), false);
assert.equal(hoja2.includes("<c r=\"H37\" t=\"inlineStr\">"), false);
assert.equal(hoja2.includes("<c r=\"J37\" t=\"inlineStr\">"), false);
assert.match(strFromU8(zip["xl/workbook.xml"]), /'P02 14C08'!\$A\$1:\$L\$77/);
assert.match(strFromU8(zip["xl/workbook.xml"]), /'SOB 01A17'!\$A\$1:\$L\$77/);
assert.ok(!zip["xl/worksheets/sheet1.xml"]);
assert.ok(zip["xl/printerSettings/printerSettings1.bin"].byteLength > 100);
const html = htmlDePlanilla(archivo);
assert.match(html, /Proteina Texturizada de Soya Molida/);
assert.match(html, /PROVEEDOR/);
assert.match(html, /14C08/);
assert.match(html, /Paleta 02/);
assert.match(html, /Alérgeno/);
assert.match(html, /Sobrante/);
assert.equal((html.match(/background:#ffff00/gi) ?? []).length, 2);
assert.match(html, /size:letter portrait/);
assert.match(html, /width:7\.8in/);
assert.equal(html.includes("transform:scale"), false);
assert.match(html, /03\/12\/2026/);
assert.match(html, /01\/05\/2027/);
assert.match(html, /data:image\/png/);
assert.equal(html.includes("ALÉRGENO"), false);
assert.equal(html.includes("REFERENCIA"), false);
const parcial = await planillaDeRecepcion([
  {
    lotId: "LT-2026-019",
    locationId: "14C08",
    pallet: 2,
    productCode: "MPCM01065",
    productName: "Proteina Texturizada de Soya Molida",
    allergen: true,
    units: 8,
    weightPerUnit: 25,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "CORPORACION TERRANOVA",
    proveedor: "CORPORACION TERRANOVA",
    measure: "kg",
    qr: "PARCIAL|SP-9|LT-2026-019|14C08|02|8|25.000|200.000",
  },
]);
const hojaParcial = strFromU8(unzipSync(parcial)["xl/worksheets/paleta1.xml"]);
assert.match(hojaParcial, /<c r="H27"[^>]*>\s*<v>8<\/v>/);
assert.match(htmlDePlanilla(parcial), /CORPORACION TERRANOVA/);
const cifras = await planillaDeRecepcion([
  {
    lotId: "LT-2026-019",
    locationId: "14C08",
    pallet: 1000,
    productCode: "MPCM01065",
    productName: "Proteina",
    units: 1,
    weightPerUnit: 1,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "X",
    measure: "kg",
  },
  {
    lotId: "LT-2026-019",
    locationId: "16D42",
    pallet: 10000,
    productCode: "MPCM01065",
    productName: "Proteina",
    units: 1,
    weightPerUnit: 1,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "X",
    measure: "kg",
  },
]);
const zipCifras = unzipSync(cifras);
const dibujoCuatro = strFromU8(zipCifras["xl/drawings/paleta1.xml"]);
const dibujoCinco = strFromU8(zipCifras["xl/drawings/paleta2.xml"]);
assert.match(dibujoCuatro, /Paleta 1000/);
assert.match(dibujoCinco, /<a:t>Paleta<\/a:t>/);
assert.match(dibujoCinco, /<a:t>10000<\/a:t>/);
assert.equal(dibujoCinco.includes("Paleta 10000"), false);
const htmlCifras = htmlDePlanilla(cifras);
assert.match(htmlCifras, /Paleta 1000/);
assert.match(htmlCifras, />Paleta</);
assert.match(htmlCifras, />10000</);
assert.equal(htmlCifras.includes("Paleta 10000"), false);
const unidades = await planillaDeRecepcion([
  {
    lotId: "LT-2026-U37",
    locationId: "05B12",
    pallet: 1,
    productCode: "MECM00999",
    productName: "Caja de cartón",
    units: 20,
    weightPerUnit: 50,
    receivedAt: "2026-12-03",
    expiresAt: "2027-05-01",
    documentRef: "FAC-U",
    measure: "u",
  },
]);
const hojaUnd = strFromU8(unzipSync(unidades)["xl/worksheets/paleta1.xml"]);
assert.match(hojaUnd, /<c r="I37"[^>]*\ss="126"/);
assert.equal(hojaUnd.includes("<c r=\"F37\" t=\"inlineStr\">"), false);
assert.equal(hojaUnd.includes("<c r=\"H37\" t=\"inlineStr\">"), false);
assert.equal(hojaUnd.includes("<c r=\"J37\" t=\"inlineStr\">"), false);
console.log("planilla ok", archivo.byteLength, columnas.join(","), filas.join(","));
}

main();
