import fs from "node:fs";
import path from "node:path";
import { daysAgoISO, isISODate, sinVencimiento, todayISO } from "./dates";
import { destinoLabel } from "./destinos";
import { cifrasPaleta, medidaDe } from "./format";
import { loteEsAlergeno, nombreEsAisladoDeSoya, productoEsAlergeno } from "./alergenos";
import type { FilaCodigoGp } from "./codigos-gp-excel";
import { leerFilasCodigosGp, medidaEmpaquePorNombre, unidadPorDefecto } from "./codigos-gp-excel";
import type { PaletaMapeo } from "./mapeo-excel";
import { inicioArregloParcial, planReception, sameWeight, weightGapMessage } from "./pallets";
import { parseLotQr } from "./qr";
import type {
  Database,
  FefoInput,
  FefoRow,
  Level,
  LocationMode,
  LabelRecord,
  ExitDestination,
  ExitRequest,
  Lot,
  LotDetail,
  PartialLabel,
  LotRow,
  MapCell,
  Measure,
  Movement,
  MovementRow,
  AvisoMovimiento,
  AvisoPasillo,
  PasilloItem,
  Product,
  RackSummary,
  TotalesMedida,
  SlotNotice,
  SlotStay,
  Stock,
} from "./types";
import {
  PASILLO,
  RACK_COUNT,
  RACK_SLOTS,
  capacityForRack,
  capacityFromSets,
  firstFree,
  firstFreeOn,
  avisoUbicacionParcial,
  ubicacionParcialInvalida,
  locationId,
  lotStatus,
  esPasillo,
  etiquetaPasillo,
  parseLocation,
  parsePasillo,
  rankFefo,
  round3,
  LEVELS,
  DEPTH_COUNT,
} from "./warehouse";

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

export type ReceiveInput = {
  lotId: string;
  productId: string;
  totalKg: number;
  palletCount: number;
  unitsPerPallet: number;
  weightPerUnit: number;
  exceptions: { count: number; units: number; weightPerUnit: number; location?: string | null }[];
  receivedAt: string;
  expiresAt: string;
  documentRef: string;
  supplierId?: string;
  mode: LocationMode;
  rack: number | null;
  level: Level | null;
  depth: number | null;
  locations: string[] | null;
  riderLocation?: string | null;
  reemplaza?: string | null;
  lotesReales?: string[] | null;
  numeroRecepcion?: string | null;
  /** Solo lo usa la prueba. En recepción real el lote nace retenido. */
  liberado?: boolean;
};

const PALLET_NOTE = /(?:^|Corrección · )Paleta (\d+)\/(\d+)/;

function kgPerUnit(stock: { weightPerUnit?: number }, lot: { weightPerUnit: number }) {
  return stock.weightPerUnit ?? lot.weightPerUnit;
}

let chain: Promise<void> = Promise.resolve();

function fail(message: string): never {
  throw new StoreError(message);
}

function loteRetenido(lot: { liberado?: boolean } | undefined) {
  return lot?.liberado === false;
}

function exigirSalida(lot: { liberado?: boolean }, destination: ExitDestination | null) {
  if (loteRetenido(lot) && destination !== "descarte") {
    fail("Este lote está retenido. Solo puede salir con destino de descarte hasta que el administrador lo libere.");
  }
}

function exigirMovible(db: Database, stock: Stock) {
  const lot = db.lots.find((item) => item.id === stock.lotId);
  if (!lot) fail("No se encontró el lote.");
  if (loteRetenido(lot)) fail("Este lote está retenido. No se puede mover hasta que el administrador lo libere.");
  for (const rider of db.stocks) {
    if (rider.id === stock.id || rider.units <= 0 || rider.locationId !== stock.locationId || rider.shared !== true) continue;
    const riderLot = db.lots.find((item) => item.id === rider.lotId);
    if (loteRetenido(riderLot)) fail("Hay un sobrante de un lote retenido en este casillero. Libera ese lote antes de mover la paleta.");
  }
}

function dataFile() {
  return process.env.ALMACEN_DATA_PATH || path.join(process.cwd(), "data", "almacen.json");
}

function emptyDb(): Database {
  return { products: [], lots: [], stocks: [], movements: [], blocks: [], labels: [], partialLabels: [], exitRequests: [], suppliers: [], impresiones: [], retirados: [], avisosMovimiento: [], seq: 1, ultimaPaleta: 0 };
}

function nombreProveedor(lot: { proveedor?: string; documentRef?: string } | undefined) {
  return lot?.proveedor?.trim() || lot?.documentRef || "";
}

function foldName(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function save(db: Database) {
  const file = dataFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(db, null, 2), "utf8");
}

function load(): Database {
  const file = dataFile();
  if (!fs.existsSync(file)) {
    const db = process.env.ALMACEN_EMPTY === "1" ? emptyDb() : seed();
    save(db);
    return db;
  }
  const raw = fs.readFileSync(file, "utf8");
  try {
    return normalize(JSON.parse(raw) as Database);
  } catch (error) {
    if (error instanceof StoreError) throw error;
    throw new StoreError("No se pudo leer la base local del almacén.");
  }
}

function usesFile() {
  return Boolean(process.env.ALMACEN_DATA_PATH) || !process.env.DATABASE_URL;
}

function documentoDe(valor: unknown): Database {
  let data = valor;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data) as unknown;
    } catch {
      fail("No se pudo leer el inventario.");
    }
  }
  if (!data || typeof data !== "object") fail("No se pudo leer el inventario.");
  return normalize(data as Database);
}

function normalize(db: Database): Database {
  if (!Array.isArray(db.products)) db.products = [];
  if (!Array.isArray(db.lots)) db.lots = [];
  if (!Array.isArray(db.stocks)) db.stocks = [];
  if (!Array.isArray(db.movements)) db.movements = [];
  if (!Array.isArray(db.blocks)) db.blocks = [];
  if (!Array.isArray(db.labels)) db.labels = [];
  if (!Array.isArray(db.partialLabels)) db.partialLabels = [];
  if (!Array.isArray(db.exitRequests)) db.exitRequests = [];
  if (!Array.isArray(db.suppliers)) db.suppliers = [];
  if (!Array.isArray(db.impresiones)) db.impresiones = [];
  if (!Array.isArray(db.retirados)) db.retirados = [];
  if (!Array.isArray(db.avisosMovimiento)) db.avisosMovimiento = [];
  db.avisosMovimiento = db.avisosMovimiento.flatMap((item) => {
    if (!item || typeof item.id !== "string" || typeof item.usuario !== "string") return [];
    if (typeof item.desde !== "string" || typeof item.hasta !== "string" || typeof item.createdAt !== "string") return [];
    const usuario = item.usuario.trim().replace(/\s+/g, " ");
    if (!usuario || !item.desde || !item.hasta) return [];
    return [{ id: item.id, usuario: usuario.slice(0, 80), desde: item.desde, hasta: item.hasta, createdAt: item.createdAt, ...(item.intercambio === true ? { intercambio: true } : {}) }];
  });
  db.impresiones = db.impresiones.flatMap((item) => {
    if (!item || typeof item.id !== "string" || typeof item.lotId !== "string") return [];
    if (typeof item.productCode !== "string" || typeof item.productName !== "string" || typeof item.createdAt !== "string") return [];
    return [{ id: item.id, lotId: item.lotId, productCode: item.productCode, productName: item.productName, createdAt: item.createdAt }];
  });
  db.suppliers = db.suppliers.flatMap((supplier) => {
    if (!supplier || typeof supplier.id !== "string" || typeof supplier.name !== "string") return [];
    const name = supplier.name.trim().replace(/\s+/g, " ");
    if (!supplier.id || name.length < 2) return [];
    return [{ id: supplier.id, name: name.slice(0, 120) }];
  });
  db.retirados = db.retirados.filter((code): code is string => typeof code === "string" && code.length > 0);
  if (!Number.isInteger(db.seq)) db.seq = 1;
  if (!Number.isInteger(db.ultimaPaleta) || db.ultimaPaleta < 0) db.ultimaPaleta = 0;
  for (const product of db.products) {
    product.allergen = productoEsAlergeno(product);
    product.packaging = product.packaging === true;
    product.measure = medidaDe(product);
  }
  const cinta = db.products.find((product) => product.code === "MECM00189");
  if (cinta) {
    cinta.packaging = true;
    cinta.measure = "m";
    if (!cinta.unit) cinta.unit = "rollo";
  } else if (!db.retirados.includes("MECM00189")) {
    db.products.push({
      id: "PRD-MECM00189",
      code: "MECM00189",
      name: "Cinta de Embalar",
      unit: "rollo",
      allergen: false,
      packaging: true,
      measure: "m",
    });
  }
  for (const lot of db.lots) {
    const product = db.products.find((item) => item.id === lot.productId);
    if (product?.allergen) lot.allergen = true;
    else if (lot.allergen !== true) lot.allergen = false;
    lot.measure = medidaDe(product ?? lot);
    const guardados = lot as Lot & { loteReal?: unknown };
    const entrada = [
      ...(Array.isArray(lot.lotesReales) ? lot.lotesReales : []),
      ...(typeof guardados.loteReal === "string" ? [guardados.loteReal] : []),
    ];
    const vistos = new Set<string>();
    const reales: string[] = [];
    for (const item of entrada) {
      if (typeof item !== "string") continue;
      const value = item.trim().toUpperCase().replace(/\s+/g, " ");
      if (!value || value.length > 40 || value.includes("|") || value.includes("·") || vistos.has(value)) continue;
      vistos.add(value);
      reales.push(value);
      if (reales.length >= 12) break;
    }
    if (reales.length) lot.lotesReales = reales;
    else delete lot.lotesReales;
    delete guardados.loteReal;
  }
  ensureLabels(db);
  return db;
}

async function readDb(): Promise<Database> {
  if (usesFile()) return load();
  return readRemote(true);
}

async function readRemote(allowRetry: boolean): Promise<Database> {
  const { connectionDied, withDb } = await import("./db");
  try {
    return await withDb(async (sql) => {
      const rows = await sql`select documento from almacen.estado where id = 1`;
      if (!rows.length) return emptyDb();
      return documentoDe(rows[0]?.documento);
    });
  } catch (error) {
    if (allowRetry && connectionDied(error)) return readRemote(false);
    throw error;
  }
}

async function writeLocked<T>(fn: (db: Database) => T): Promise<T> {
  if (usesFile()) {
    const data = load();
    const result = fn(data);
    save(data);
    return result;
  }
  const { withDb } = await import("./db");
  return withDb((sql) => sql.begin(async (tx) => {
    const rows = await tx`select documento from almacen.estado where id = 1 for update`;
    const data = rows.length ? documentoDe(rows[0]?.documento) : emptyDb();
    const result = fn(data);
    const payload = tx.json(data);
    if (rows.length) {
      await tx`update almacen.estado set documento = ${payload}, actualizado_en = now() where id = 1`;
    } else {
      await tx`insert into almacen.estado (id, documento) values (1, ${payload})`;
    }
    return result;
  }));
}

function update<T>(fn: (db: Database) => T): Promise<T> {
  const run = chain.then(() => writeLocked(fn));
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function pendingUnits(db: Database, stockId: string) {
  let total = 0;
  for (const item of db.exitRequests) {
    if (item.status === "pendiente" && item.stockId === stockId) total += item.units;
  }
  return total;
}

function pendingByStock(db: Database) {
  const reserved = new Map<string, number>();
  for (const item of db.exitRequests) {
    if (item.status !== "pendiente") continue;
    reserved.set(item.stockId, (reserved.get(item.stockId) ?? 0) + item.units);
  }
  return reserved;
}

function assertQr(stock: Stock, lotId: string, qr: string) {
  if (!qr) return;
  let parsed: ReturnType<typeof parseLotQr>;
  try {
    parsed = parseLotQr(qr);
  } catch (error) {
    fail(error instanceof Error ? error.message : "El QR no se pudo leer.");
  }
  if (parsed.lotId !== lotId.toUpperCase()) fail("El código escaneado no corresponde a este lote.");
  if (parsed.pallet != null && stock.pallet != null && parsed.pallet !== stock.pallet) fail("El QR corresponde a otra paleta.");
  const samePallet = parsed.pallet != null && stock.pallet === parsed.pallet;
  if (parsed.locationId && parsed.locationId !== stock.locationId.toUpperCase() && !samePallet) fail("El QR corresponde a otra ubicación.");
}

/** Las paletas que esperan en la bandeja de salida no ocupan puesto FEFO. */
function sinBandeja<T extends { stockId: string; priority: number | null }>(rows: T[], reserved: Map<string, number>): T[] {
  let priority = 0;
  return rows.map((row) => {
    if (row.priority == null) return row;
    if ((reserved.get(row.stockId) ?? 0) > 0) return { ...row, priority: null };
    priority += 1;
    return { ...row, priority };
  });
}

function fueraDeFefo(db: Database, stock: Stock) {
  const lot = db.lots.find((item) => item.id === stock.lotId);
  if (!lot) return true;
  for (const row of fefoForProduct(db, lot.productId)) {
    if (row.stockId === stock.id) return row.expired;
    if (row.priority != null) return true;
  }
  return true;
}

function unidadesDesdeCantidad(stock: Stock, lot: Lot, cantidad: number, libre: number) {
  const medida = lot.measure ?? "kg";
  const nombre = medida === "m" ? "metros" : medida === "u" ? "unidades" : "kilos";
  if (!(cantidad > 0) || !Number.isFinite(cantidad)) fail(`Indica los ${nombre} que salen.`);
  const cada = kgPerUnit(stock, lot);
  if (!(cada > 0)) fail("Esta paleta no tiene la medida de cada saco.");
  const tope = round3(libre * cada);
  if (cantidad > tope + 0.0005) fail("La cantidad supera el saldo de la paleta.");
  if (Math.abs(cantidad - tope) <= 0.0005) return libre;
  const unidades = round3(cantidad / cada);
  if (!(unidades > 0)) fail(`Indica los ${nombre} que salen.`);
  return unidades;
}

function queueExit(db: Database, stock: Stock, units: number, destination: ExitDestination, requestedBy: string, observation: string) {
  const lot = db.lots.find((item) => item.id === stock.lotId);
  if (!lot) fail("No se encontró el lote.");
  exigirSalida(lot, destination);
  const discard = destination === "descarte";
  if (!discard && !sinVencimiento(lot.expiresAt) && lot.expiresAt < todayISO()) fail("Este lote está vencido y no se despacha.");
  if (!(units > 0) || !Number.isFinite(units)) fail(discard ? "Indica cuánto se descarta." : "Indica cuánto sale.");
  const pedidas = round3(units);
  const libre = stock.units - pendingUnits(db, stock.id);
  if (pedidas > libre + 0.0005) {
    fail(libre < stock.units ? "Parte de esta paleta ya está en la bandeja. Solo puedes marcar el saldo que queda." : "La cantidad supera el saldo de la paleta.");
  }
  const sale = pedidas >= libre - 0.0005 ? libre : pedidas;
  const nota = observation.trim().replace(/\s+/g, " ");
  if (!discard && fueraDeFefo(db, stock) && nota === "") fail("Indica en la observación por qué se despacha una paleta que FEFO no recomienda.");
  if (nota.length > 240) fail("La observación es demasiado larga.");
  const request: ExitRequest = {
    id: nextId(db, "BS"),
    stockId: stock.id,
    lotId: lot.id,
    locationId: stock.locationId,
    pallet: stock.pallet ?? null,
    units: sale,
    weight: round3(sale * kgPerUnit(stock, lot)),
    destination,
    requestedBy: requestedBy.trim() || "Almacén",
    requestedAt: new Date().toISOString(),
    observation: nota,
    status: "pendiente",
    decidedBy: null,
    decidedAt: null,
  };
  db.exitRequests.push(request);
  return { id: request.id };
}

function nextId(db: Database, prefix: string) {
  const id = `${prefix}-${db.seq}`;
  db.seq += 1;
  return id;
}

function nextLotId(db: Database, receivedAt: string) {
  const year = receivedAt.slice(0, 4);
  let max = 0;
  const pattern = new RegExp(`^LT-${year}-(\\d+)$`);
  for (const lot of db.lots) {
    const match = pattern.exec(lot.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `LT-${year}-${String(max + 1).padStart(3, "0")}`;
}

function validarNuevoLot(db: Database, raw: string, excepto?: string) {
  const id = raw.trim();
  if (id.length < 2) fail("Indica el lote asignado.");
  if (id.length > 40) fail("El lote asignado es demasiado largo.");
  if (id.includes("|")) fail("El lote asignado no puede llevar el carácter |.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(id)) fail("El lote asignado solo puede usar letras, números, guiones, puntos y barras.");
  const key = id.toUpperCase();
  const propio = excepto?.trim().toUpperCase();
  if (db.lots.some((lot) => lot.id.toUpperCase() === key && lot.id.toUpperCase() !== propio)) fail("Ya existe un lote con ese número.");
  return key;
}

function validarNumeroRecepcion(db: Database, raw: string | null | undefined, previo?: Lot) {
  const numero = (raw ?? "").trim();
  if (!numero) return null;
  if (!/^\d{6}$/.test(numero)) fail("El número de recepción tiene que tener 6 dígitos.");
  if (previo?.numerosRecepcion?.includes(numero)) return numero;
  const otro = db.lots.find((lot) => lot.id !== previo?.id && lot.numerosRecepcion?.includes(numero));
  if (otro) fail(`El número de recepción ${numero} ya está registrado en el lote ${otro.impreso ?? otro.id}.`);
  return numero;
}

function anotarNumeroRecepcion(lot: Lot, numero: string | null) {
  if (!numero) return;
  if (!lot.numerosRecepcion?.includes(numero)) lot.numerosRecepcion = [...(lot.numerosRecepcion ?? []), numero];
}

function occupiedSet(db: Database) {
  const set = new Set<string>();
  for (const stock of db.stocks) {
    if (stock.units > 0 && parseLocation(stock.locationId)) set.add(stock.locationId);
  }
  return set;
}

function blockedSet(db: Database) {
  return new Set(db.blocks.map((block) => block.locationId));
}

function productMap(db: Database) {
  return new Map(db.products.map((product) => [product.id, product]));
}

function pushMovement(db: Database, movement: Omit<Movement, "id">) {
  const id = nextId(db, "MV");
  db.movements.push({ ...movement, id });
  return id;
}

function labelKey(label: { lotId: string; locationId: string; pallet?: number }) {
  return `${label.lotId}|${label.locationId}|${label.pallet ?? ""}`;
}

function ensureLabels(db: Database) {
  if (!Array.isArray(db.labels)) db.labels = [];
  const seen = new Set(db.labels.map((label) => labelKey(label)));
  const palletVisto = new Set(db.labels.flatMap((label) => (label.pallet != null ? [`${label.lotId}|${label.pallet}`] : [])));
  for (const movement of db.movements) {
    if (movement.type !== "entrada" || !movement.lotId) continue;
    const note = PALLET_NOTE.exec(movement.note);
    const pallet = note ? Number(note[1]) : undefined;
    const palletCount = note ? Number(note[2]) : undefined;
    if (pallet != null && palletVisto.has(`${movement.lotId}|${pallet}`)) continue;
    const stock =
      pallet != null ? db.stocks.find((item) => item.lotId === movement.lotId && item.pallet === pallet && item.units > 0) : undefined;
    const locationId = stock?.locationId ?? movement.locationId;
    const key = labelKey({ lotId: movement.lotId, locationId, pallet });
    if (seen.has(key)) continue;
    const haySaldo = db.stocks.some((item) => item.lotId === movement.lotId && item.units > 0 && item.locationId === locationId);
    if (!haySaldo) continue;
    seen.add(key);
    if (pallet != null) palletVisto.add(`${movement.lotId}|${pallet}`);
    db.labels.push({
      id: `ETQ-${movement.id}`,
      lotId: movement.lotId,
      locationId,
      createdAt: movement.createdAt,
      pallet,
      palletCount,
      units: movement.units,
      weightPerUnit: movement.units > 0 ? round3(movement.weight / movement.units) : undefined,
    });
  }
}

function rememberLabel(db: Database, label: Omit<LabelRecord, "id">) {
  if (!Array.isArray(db.labels)) db.labels = [];
  const key = labelKey(label);
  if (db.labels.some((item) => labelKey(item) === key)) return;
  db.labels.push({ ...label, id: nextId(db, "ETQ") });
}

function lotRows(db: Database): LotRow[] {
  const products = productMap(db);
  const today = todayISO();
  const rows: LotRow[] = [];
  for (const lot of db.lots) {
    const product = products.get(lot.productId);
    if (!product) continue;
    const live = db.stocks.filter((stock) => stock.lotId === lot.id && stock.units > 0);
    const locations = live.map((stock) => ({
      stockId: stock.id,
      locationId: stock.locationId,
      units: stock.units,
      temporary: stock.temporary,
      pallet: stock.pallet ?? null,
      weightPerUnit: kgPerUnit(stock, lot),
      shared: stock.shared === true,
    }));
    const unitsAvailable = locations.reduce((sum, location) => sum + location.units, 0);
    const weightAvailable = round3(live.reduce((sum, stock) => sum + stock.units * kgPerUnit(stock, lot), 0));
    rows.push({
      id: lot.id,
      productId: product.id,
      productCode: product.code,
      productName: product.name,
      unit: product.unit,
      unitsReceived: lot.unitsReceived,
      unitsAvailable,
      weightPerUnit: lot.weightPerUnit,
      weightAvailable,
      receivedAt: lot.receivedAt,
      expiresAt: lot.expiresAt,
      status: lotStatus(unitsAvailable, lot.expiresAt, today),
      allergen: loteEsAlergeno(lot, product),
      measure: medidaDe(product),
      locations,
    });
  }
  return rows.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.id.localeCompare(b.id));
}

function fefoForProduct(db: Database, productId: string): FefoRow[] {
  const today = todayISO();
  const inputs = [];
  for (const stock of db.stocks) {
    if (stock.units <= 0) continue;
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot || lot.productId !== productId) continue;
    inputs.push({
      stockId: stock.id,
      lotId: lot.id,
      locationId: stock.locationId,
      units: stock.units,
      weightPerUnit: kgPerUnit(stock, lot),
      expiresAt: lot.expiresAt,
      receivedAt: lot.receivedAt,
      temporary: stock.temporary,
    });
  }
  return sinBandeja(rankFefo(inputs, today), pendingByStock(db)).map((row) => ({
    stockId: row.stockId,
    lotId: row.lotId,
    locationId: row.locationId,
    units: row.units,
    weight: row.weight,
    expiresAt: row.expiresAt,
    temporary: row.temporary,
    expired: row.expired,
    priority: row.priority,
    status: lotStatus(row.units, row.expiresAt, today),
  }));
}

function totalesMedida(db: Database, rack?: number): TotalesMedida {
  const products = productMap(db);
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const totales: TotalesMedida = { kg: 0, m: 0, u: 0 };
  for (const stock of db.stocks) {
    if (stock.units <= 0) continue;
    if (rack != null) {
      const parsed = parseLocation(stock.locationId);
      if (!parsed || parsed.rack !== rack) continue;
    }
    const lot = lots.get(stock.lotId);
    if (!lot) continue;
    const product = products.get(lot.productId);
    const measure = medidaDe({ code: product?.code, measure: lot.measure ?? product?.measure });
    totales[measure] = round3(totales[measure] + stock.units * kgPerUnit(stock, lot));
  }
  return totales;
}

function rackSummaries(occupied: Set<string>, blocked: Set<string>): RackSummary[] {
  return Array.from({ length: RACK_COUNT }, (_, index) => {
    const rack = index + 1;
    return { rack, ...capacityForRack(rack, occupied, blocked) };
  });
}

function movementRows(db: Database, limit?: number): MovementRow[] {
  const products = productMap(db);
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const rows = [...db.movements].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sliced = limit ? rows.slice(0, limit) : rows;
  return sliced.map((movement) => {
    const lot = movement.lotId ? lots.get(movement.lotId) : undefined;
    const product = lot ? products.get(lot.productId) : undefined;
    return { ...movement, productCode: product?.code ?? null, measure: medidaDe({ code: product?.code, measure: lot?.measure }) };
  });
}

export async function getDashboard() {
  const db = await readDb();
  const occupied = occupiedSet(db);
  const blocked = blockedSet(db);
  const rows = lotRows(db);
  const products = productMap(db);
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const pasillo: PasilloItem[] = db.stocks
    .filter((stock) => stock.units > 0 && esPasillo(stock.locationId))
    .map((stock) => {
      const lot = lots.get(stock.lotId);
      const product = lot ? products.get(lot.productId) : undefined;
      return {
        stockId: stock.id,
        lotId: stock.lotId,
        locationId: stock.locationId,
        productCode: product?.code ?? "",
        productName: product?.name ?? "Producto",
        unit: product?.unit ?? "unidad",
        units: stock.units,
        weight: lot ? round3(stock.units * kgPerUnit(stock, lot)) : 0,
        measure: medidaDe({ code: product?.code, measure: lot?.measure }),
        expiresAt: lot?.expiresAt ?? "",
        allergen: loteEsAlergeno(lot, product),
        retenido: loteRetenido(lot),
      };
    });
  return {
    capacity: capacityFromSets(occupied, blocked),
    totales: totalesMedida(db),
    racks: rackSummaries(occupied, blocked),
    pasillo,
    alerts: {
      expired: rows.filter((row) => row.status === "vencido").length,
      soon: rows.filter((row) => row.status === "por-vencer").length,
      pasillo: pasillo.length,
      pendingExits: db.exitRequests.filter((item) => item.status === "pendiente").length,
      retenidos: db.lots.filter((lot) => loteRetenido(lot) && db.stocks.some((stock) => stock.lotId === lot.id && stock.units > 0)).length,
    },
    watch: rows.filter((row) => row.unitsAvailable > 0 && (row.status === "vencido" || row.status === "por-vencer")).slice(0, 6),
    movements: movementRows(db, 8),
  };
}

export async function getLotesRetenidos() {
  const db = await readDb();
  const retenidos = new Set(db.lots.filter((lot) => loteRetenido(lot)).map((lot) => lot.id));
  return lotRows(db)
    .filter((row) => retenidos.has(row.id) && row.unitsAvailable > 0)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id));
}

export function liberarLote(lotId: string) {
  return update((db) => {
    const clave = lotId.trim().toUpperCase();
    const lot = db.lots.find((item) => item.id.toUpperCase() === clave);
    if (!lot) fail("No se encontró el lote.");
    if (!loteRetenido(lot)) fail("Ese lote ya está liberado.");
    lot.liberado = true;
    return { lotId: lot.id };
  });
}

export async function getAvisosPasillo(): Promise<AvisoPasillo[]> {
  const db = await readDb();
  const products = productMap(db);
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const grupos = new Map<string, { pasillos: Set<string>; paletas: Set<string> }>();
  for (const stock of db.stocks) {
    if (stock.units <= 0 || !esPasillo(stock.locationId)) continue;
    const grupo = grupos.get(stock.lotId) ?? { pasillos: new Set<string>(), paletas: new Set<string>() };
    grupo.pasillos.add(etiquetaPasillo(stock.locationId));
    grupo.paletas.add(clavePaletaFisica(stock));
    grupos.set(stock.lotId, grupo);
  }
  return [...grupos.entries()]
    .map(([lotId, grupo]) => {
      const lot = lots.get(lotId);
      const product = lot ? products.get(lot.productId) : undefined;
      return {
        lotId,
        productCode: product?.code ?? "",
        productName: product?.name ?? "",
        pasillos: [...grupo.pasillos].sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
        paletas: grupo.paletas.size,
        retenido: loteRetenido(lot),
      };
    })
    .sort((a, b) => a.lotId.localeCompare(b.lotId));
}

export async function getAvisosMovimiento(): Promise<AvisoMovimiento[]> {
  const db = await readDb();
  return [...(db.avisosMovimiento ?? [])].reverse();
}

function avisarMovimiento(db: Database, actor: { nombre: string; rango: string } | null | undefined, desde: string, hasta: string, intercambio = false) {
  if (actor?.rango !== "pesador") return;
  const usuario = actor.nombre.trim().replace(/\s+/g, " ");
  if (!usuario) return;
  if (!Array.isArray(db.avisosMovimiento)) db.avisosMovimiento = [];
  db.avisosMovimiento.push({
    id: nextId(db, "AM"),
    usuario: usuario.slice(0, 80),
    desde,
    hasta,
    createdAt: new Date().toISOString(),
    ...(intercambio ? { intercambio: true } : {}),
  });
  if (db.avisosMovimiento.length > 80) db.avisosMovimiento.splice(0, db.avisosMovimiento.length - 80);
}

export async function getReceptionContext() {
  const db = await readDb();
  const occupied = occupiedSet(db);
  const blocked = blockedSet(db);
  return {
    products: [...db.products].sort((a, b) => a.code.localeCompare(b.code)),
    suggestion: firstFree(occupied, blocked),
    capacity: capacityFromSets(occupied, blocked),
    pasillo: db.stocks.filter((stock) => esPasillo(stock.locationId) && stock.units > 0).length,
    siguientePaleta: db.ultimaPaleta + 1,
    today: todayISO(),
    unavailable: [...occupied, ...blocked],
    occupied: [...occupied].sort(),
    suppliers: [...db.suppliers].sort((a, b) => a.name.localeCompare(b.name, "es")),
  };
}

function filtrarLotes(rows: LotRow[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) => {
    const blob = [row.id, row.productCode, row.productName, ...row.locations.map((location) => location.locationId)]
      .join(" ")
      .toLowerCase();
    return blob.includes(q);
  });
}

export type BalanceProducto = {
  productId: string;
  productCode: string;
  productName: string;
  measure: Measure;
  entrado: number;
  despachado: number;
  real: number;
};

function productoDeConsulta(db: Database, query: string) {
  const q = foldName(query.trim());
  if (!q) return null;
  const exactCode = db.products.filter((product) => foldName(product.code) === q);
  if (exactCode.length === 1) return exactCode[0];
  const exactName = db.products.filter((product) => foldName(product.name) === q);
  if (exactName.length === 1) return exactName[0];
  const parcial = db.products.filter((product) => foldName(product.code).includes(q) || foldName(product.name).includes(q));
  return parcial.length === 1 ? parcial[0] : null;
}

export type OpcionInventario = {
  tipo: "producto" | "lote";
  consulta: string;
  titulo: string;
  detalle: string;
};

function opcionesInventario(db: Database, rows: LotRow[]): OpcionInventario[] {
  const products = productMap(db);
  const vistos = new Set<string>();
  const opciones: OpcionInventario[] = [];
  const ordenadas = [...rows].sort((a, b) => a.productCode.localeCompare(b.productCode) || a.id.localeCompare(b.id));
  for (const row of ordenadas) {
    if (vistos.has(row.productId)) continue;
    vistos.add(row.productId);
    const product = products.get(row.productId);
    const marcas = [product?.packaging ? "Empaque" : "Materia prima", row.allergen ? "Alérgeno" : ""].filter(Boolean);
    opciones.push({
      tipo: "producto",
      consulta: row.productCode,
      titulo: `${row.productCode} · ${row.productName}`,
      detalle: marcas.join(" · "),
    });
  }
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    opciones.push({
      tipo: "lote",
      consulta: row.id,
      titulo: row.id,
      detalle: `${row.productCode} · ${row.productName}`,
    });
  }
  return opciones;
}

function balanceDeBusqueda(db: Database, product: Product): BalanceProducto {
  const lotIds = new Set(db.lots.filter((lot) => lot.productId === product.id).map((lot) => lot.id));
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  let entrado = 0;
  let despachado = 0;
  for (const movement of db.movements) {
    if (!movement.lotId || !lotIds.has(movement.lotId)) continue;
    if (movement.type === "entrada") entrado += movement.weight;
    else if (movement.type === "salida") despachado += movement.weight;
  }
  let real = 0;
  for (const stock of db.stocks) {
    if (stock.units <= 0 || !lotIds.has(stock.lotId)) continue;
    const lot = lots.get(stock.lotId);
    if (!lot) continue;
    real += stock.units * kgPerUnit(stock, lot);
  }
  return {
    productId: product.id,
    productCode: product.code,
    productName: product.name,
    measure: medidaDe(product),
    entrado: round3(entrado),
    despachado: round3(despachado),
    real: round3(real),
  };
}

export async function getLots(query: string) {
  return filtrarLotes(lotRows(await readDb()), query);
}

export async function getInventario(query: string) {
  const db = await readDb();
  const todos = lotRows(db);
  const q = foldName(query.trim());
  const loteExacto = q ? todos.filter((row) => foldName(row.id) === q) : [];
  const producto = loteExacto.length === 1 ? null : productoDeConsulta(db, query);
  const rows = producto
    ? todos.filter((row) => row.productId === producto.id)
    : loteExacto.length === 1
      ? loteExacto
      : filtrarLotes(todos, query);
  return {
    rows,
    balance: producto && rows.length > 0 ? balanceDeBusqueda(db, producto) : null,
    opciones: opcionesInventario(db, todos),
  };
}

export async function getLotDetail(id: string): Promise<LotDetail | null> {
  const db = await readDb();
  const lot = db.lots.find((item) => item.id === id);
  if (!lot) return null;
  const product = db.products.find((item) => item.id === lot.productId);
  if (!product) return null;
  const today = todayISO();
  const stocks = db.stocks
    .filter((stock) => stock.lotId === lot.id && stock.units > 0)
    .map((stock) => ({
      stockId: stock.id,
      locationId: stock.locationId,
      units: stock.units,
      temporary: stock.temporary,
      pallet: stock.pallet ?? null,
      weightPerUnit: kgPerUnit(stock, lot),
      weight: round3(stock.units * kgPerUnit(stock, lot)),
      shared: stock.shared === true,
    }))
    .sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0) || a.locationId.localeCompare(b.locationId));
  const unitsAvailable = stocks.reduce((sum, stock) => sum + stock.units, 0);
  const weightAvailable = round3(stocks.reduce((sum, stock) => sum + stock.weight, 0));
  const ranked = fefoForProduct(db, product.id).filter((row) => !row.expired);
  return {
    lot,
    product,
    status: lotStatus(unitsAvailable, lot.expiresAt, today),
    unitsAvailable,
    weightAvailable,
    stocks,
    movements: db.movements.filter((movement) => movement.lotId === lot.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    fefoPriority: ranked.find((row) => row.lotId === lot.id && row.priority != null)?.priority ?? null,
    enBandeja: ranked.some((row) => row.lotId === lot.id && row.priority == null),
    suggestion: firstFree(occupiedSet(db), blockedSet(db)),
    impresiones: db.impresiones.filter((item) => item.lotId === lot.id).length,
  };
}

export async function datosParaPlanilla(lotId: string) {
  const db = await readDb();
  const lot = db.lots.find((item) => item.id === lotId);
  const product = lot ? db.products.find((item) => item.id === lot.productId) : undefined;
  if (!lot || !product) return null;
  const filaDe = (item: { locationId: string; pallet?: number | null; shared?: boolean; units: number; weightPerUnit: number }) => ({
    locationId: item.locationId,
    pallet: item.pallet ?? null,
    shared: item.shared === true,
    units: item.units,
    weightPerUnit: item.weightPerUnit,
  });
  return {
    lotId: lot.id,
    productCode: product.code,
    productName: product.name,
    allergen: loteEsAlergeno(lot, product),
    receivedAt: lot.receivedAt,
    expiresAt: lot.expiresAt,
    documentRef: nombreProveedor(lot),
    proveedor: nombreProveedor(lot),
    measure: medidaDe(product),
    stocks: db.stocks
      .filter((stock) => stock.lotId === lot.id && stock.units > 0)
      .map((stock) => filaDe({ locationId: stock.locationId, pallet: stock.pallet ?? null, shared: stock.shared, units: stock.units, weightPerUnit: kgPerUnit(stock, lot) })),
    labels: db.labels
      .filter((label) => label.lotId === lot.id)
      .map((label) =>
        filaDe({
          locationId: label.locationId,
          pallet: label.pallet ?? null,
          shared: label.shared,
          units: label.units ?? lot.unitsReceived,
          weightPerUnit: label.weightPerUnit ?? lot.weightPerUnit,
        }),
      ),
  };
}

export async function filasDePlanilla(pedidos: { lotId: string; locationId: string; pallet: number | null; shared?: boolean }[]) {
  const db = await readDb();
  const products = productMap(db);
  const cache = new Map<string, { lot: (typeof db.lots)[number]; product: NonNullable<ReturnType<typeof products.get>> }>();
  const filas = [];
  for (const pedido of pedidos) {
    let par = cache.get(pedido.lotId);
    if (!par) {
      const lot = db.lots.find((item) => item.id === pedido.lotId);
      const product = lot ? products.get(lot.productId) : undefined;
      if (!lot || !product) continue;
      par = { lot, product };
      cache.set(pedido.lotId, par);
    }
    const { lot, product } = par;
    const stocks = db.stocks
      .filter((stock) => stock.lotId === lot.id && stock.units > 0)
      .map((stock) => ({
        locationId: stock.locationId,
        pallet: stock.pallet ?? null,
        shared: stock.shared === true,
        units: stock.units,
        weightPerUnit: kgPerUnit(stock, lot),
        composicion: stock.composicion,
      }));
    const labels = db.labels
      .filter((label) => label.lotId === lot.id)
      .map((label) => ({
        locationId: label.locationId,
        pallet: label.pallet ?? null,
        shared: label.shared === true,
        units: label.units ?? lot.unitsReceived,
        weightPerUnit: label.weightPerUnit ?? lot.weightPerUnit,
        composicion: label.composicion,
      }));
    const misma = (fila: { locationId: string; pallet: number | null; shared: boolean }) => {
      if (fila.locationId !== pedido.locationId) return false;
      if (pedido.shared || pedido.pallet === 0) return fila.shared || fila.pallet === 0;
      return fila.pallet === pedido.pallet && !fila.shared;
    };
    const porLugar = stocks.find(misma);
    const porPaleta =
      !porLugar && !pedido.shared && pedido.pallet != null
        ? stocks.find((fila) => fila.pallet === pedido.pallet && !fila.shared)
        : undefined;
    const fila = porLugar ?? porPaleta ?? labels.find(misma);
    if (!fila) continue;
    filas.push({
      lotId: lot.id,
      loteVisible: lot.impreso ?? lot.id,
      locationId: fila.locationId,
      pallet: fila.pallet,
      shared: fila.shared,
      productCode: product.code,
      productName: product.name,
      allergen: loteEsAlergeno(lot, product),
      units: fila.units,
      weightPerUnit: fila.weightPerUnit,
      receivedAt: lot.receivedAt,
      expiresAt: lot.expiresAt,
      documentRef: nombreProveedor(lot),
      proveedor: nombreProveedor(lot),
      measure: medidaDe(product),
      composicion: "composicion" in fila ? fila.composicion : undefined,
    });
  }
  return filas;
}

export async function getDispatch(productId: string | null) {
  const db = await readDb();
  const products = [...db.products].sort((a, b) => a.code.localeCompare(b.code));
  const product = products.find((item) => item.id === productId) ?? null;
  return { products, product, rows: dispatchRows(db, product?.id ?? null) };
}

function dispatchRows(db: Database, productId: string | null) {
  const today = todayISO();
  const products = productMap(db);
  const meta = new Map<string, { productId: string; productCode: string; productName: string; unit: string; allergen: boolean; shared: boolean; measure: Measure; retenido: boolean; pallet: number | null; grupoId: string | null }>();
  const inputs: FefoInput[] = [];
  for (const stock of db.stocks) {
    if (stock.units <= 0) continue;
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot || (productId && lot.productId !== productId)) continue;
    const product = products.get(lot.productId);
    if (!product) continue;
    meta.set(stock.id, {
      productId: product.id,
      productCode: product.code,
      productName: product.name,
      unit: product.unit,
      allergen: loteEsAlergeno(lot, product),
      shared: stock.shared === true,
      measure: medidaDe(product),
      retenido: loteRetenido(lot),
      pallet: stock.shared === true ? null : (stock.pallet ?? null),
      grupoId: stock.shared === true ? null : (stock.grupoId ?? null),
    });
    inputs.push({
      stockId: stock.id,
      lotId: lot.id,
      locationId: stock.locationId,
      units: stock.units,
      weightPerUnit: kgPerUnit(stock, lot),
      expiresAt: lot.expiresAt,
      receivedAt: lot.receivedAt,
      temporary: stock.temporary,
    });
  }
  const reserved = pendingByStock(db);
  const porCasillero = new Map<string, number>();
  for (const stock of db.stocks) {
    if (stock.units > 0 && !esPasillo(stock.locationId)) porCasillero.set(stock.locationId, (porCasillero.get(stock.locationId) ?? 0) + 1);
  }
  const ranked = sinBandeja(rankFefo(inputs, today), reserved);
  const primera = new Set<string>();
  const vista = new Set<string>();
  for (const row of ranked) {
    if (row.expired || meta.get(row.stockId)?.retenido) continue;
    if ((reserved.get(row.stockId) ?? 0) > 0) {
      // El saldo que queda en una paleta ya enviada a la bandeja se puede despachar si no hay otra disponible antes.
      if (!vista.has(meta.get(row.stockId)?.productId ?? "")) primera.add(row.stockId);
      continue;
    }
    const productId = meta.get(row.stockId)?.productId ?? "";
    if (vista.has(productId)) continue;
    vista.add(productId);
    primera.add(row.stockId);
  }
  return ranked.map((row) => {
    const product = meta.get(row.stockId);
    const held = reserved.get(row.stockId) ?? 0;
    const units = Math.max(0, row.units - held);
    return {
      stockId: row.stockId,
      lotId: row.lotId,
      locationId: row.locationId,
      units,
      weight: round3(units * row.weightPerUnit),
      reserved: held > 0,
      expiresAt: row.expiresAt,
      temporary: row.temporary,
      expired: row.expired,
      priority: row.priority,
      status: lotStatus(row.units, row.expiresAt, today),
      productId: product?.productId ?? "",
      productCode: product?.productCode ?? "",
      productName: product?.productName ?? "",
      unit: product?.unit ?? "unidad",
      weightPerUnit: row.weightPerUnit,
      allergen: product?.allergen ?? false,
      shared: product?.shared ?? false,
      measure: product?.measure ?? "kg",
      retenido: product?.retenido ?? false,
      recommended: primera.has(row.stockId),
      pallet: product?.pallet ?? null,
      grupoId: product?.grupoId ?? null,
      comparteCasillero: (porCasillero.get(row.locationId) ?? 0) > 1,
    };
  });
}

function etiquetasDe(db: Database) {
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const products = productMap(db);
  return [...db.labels]
    .map((label) => {
      const lot = lots.get(label.lotId);
      const product = lot ? products.get(lot.productId) : undefined;
      if (!lot || !product) return null;
      const units = label.units ?? lot.unitsReceived;
      const weightPerUnit = label.weightPerUnit ?? lot.weightPerUnit;
      return {
        id: label.id,
        lotId: lot.id,
        locationId: label.locationId,
        createdAt: label.createdAt,
        productCode: product.code,
        productName: product.name,
        unit: product.unit,
        units,
        weightPerUnit,
        weight: round3(units * weightPerUnit),
        pallet: label.pallet ?? null,
        palletCount: label.palletCount ?? lot.palletCount ?? null,
        receivedAt: lot.receivedAt,
        expiresAt: lot.expiresAt,
        documentRef: nombreProveedor(lot),
        allergen: loteEsAlergeno(lot, product),
        shared: label.shared === true,
        measure: medidaDe(product),
      };
    })
    .filter((label) => label != null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.lotId.localeCompare(b.lotId) || (a.pallet ?? 0) - (b.pallet ?? 0));
}

export async function getLabels() {
  return etiquetasDe(await readDb());
}

export async function datosDeEtiquetas() {
  const db = await readDb();
  return {
    labels: etiquetasDe(db),
    parciales: [...db.partialLabels]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
      .map((label) => partialLabelView(db, label)),
  };
}

function plegar(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export async function buscarEtiquetas(consulta: string, tope = 150) {
  const q = plegar(consulta.trim());
  if (q.length < 2) {
    return { labels: [], parciales: [], totalPaletas: 0, totalParciales: 0, corta: true };
  }
  const { labels, parciales } = await datosDeEtiquetas();
  const paletas = labels.filter((label) =>
    plegar([label.lotId, label.productCode, label.productName, label.locationId, label.documentRef, label.pallet != null ? String(label.pallet) : ""].join(" ")).includes(q),
  );
  const salidas = parciales.filter((label) =>
    plegar([label.id, label.lotId, label.productCode, label.productName, label.locationId, label.pallet != null ? String(label.pallet) : ""].join(" ")).includes(q),
  );
  return {
    labels: paletas.slice(0, tope),
    parciales: salidas.slice(0, tope),
    totalPaletas: paletas.length,
    totalParciales: salidas.length,
    corta: false,
  };
}

function partialLabelView(db: Database, label: PartialLabel) {
  const lot = db.lots.find((item) => item.id === label.lotId);
  const product = lot ? productMap(db).get(lot.productId) : undefined;
  return {
    ...label,
    productCode: product?.code ?? "",
    productName: product?.name ?? "",
    unit: product?.unit ?? "saco",
    measure: medidaDe({ code: product?.code, measure: lot?.measure }),
    receivedAt: lot?.receivedAt ?? "",
    expiresAt: lot?.expiresAt ?? "",
    documentRef: nombreProveedor(lot),
    allergen: loteEsAlergeno(lot, product),
  };
}

export async function getPartialLabel(id: string) {
  const db = await readDb();
  const label = db.partialLabels.find((item) => item.id === id);
  if (!label) return null;
  return partialLabelView(db, label);
}

export async function listPartialLabels() {
  const db = await readDb();
  return [...db.partialLabels]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    .map((label) => partialLabelView(db, label));
}

export async function getHistory(type: "entrada" | "salida") {
  const db = await readDb();
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const products = productMap(db);
  return db.movements
    .filter((movement) => movement.type === type && movement.lotId)
    .map((movement) => {
      const lot = movement.lotId ? lots.get(movement.lotId) : undefined;
      const product = lot ? products.get(lot.productId) : undefined;
      return {
        id: movement.id,
        createdAt: movement.createdAt,
        lotId: movement.lotId ?? "",
        productCode: product?.code ?? "",
        productName: product?.name ?? "",
        unit: product?.unit ?? "",
        measure: medidaDe({ code: product?.code, measure: lot?.measure }),
        locationId: movement.locationId,
        units: movement.units,
        weight: movement.weight,
        note: movement.note,
        destination: movement.destination ?? null,
        documentRef: nombreProveedor(lot),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export async function listarImpresiones() {
  const db = await readDb();
  return [...db.impresiones].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function registrarImpresion(input: { lotIds?: string[]; parcialId?: string }) {
  return update((db) => {
    const ids: string[] = [];
    const visto = new Set<string>();
    const agregar = (id: string) => {
      const key = id.trim().toUpperCase();
      if (!key || visto.has(key)) return;
      visto.add(key);
      ids.push(key);
    };
    if (input.parcialId?.trim()) {
      const parcial = db.partialLabels.find((item) => item.id === input.parcialId);
      if (!parcial) fail("No se encontró la planilla de esa salida.");
      agregar(parcial.lotId);
    }
    const lista = input.lotIds ?? [];
    if (lista.length > 150) fail("Son demasiadas planillas de una vez.");
    for (const id of lista) {
      if (typeof id !== "string") fail("No se pudo identificar el lote.");
      agregar(id);
    }
    if (ids.length === 0) fail("No hay planillas para anotar.");
    const filas = ids.map((lotId) => {
      const lot = db.lots.find((item) => item.id.toUpperCase() === lotId);
      if (!lot) fail(`No se encontró el lote ${lotId}.`);
      const product = db.products.find((item) => item.id === lot.productId);
      if (!product) fail(`No se encontró el producto del lote ${lot.id}.`);
      return { lotId: lot.id, productCode: product.code, productName: product.name };
    });
    const createdAt = new Date().toISOString();
    for (const fila of filas) db.impresiones.push({ id: nextId(db, "IM"), ...fila, createdAt });
    return filas.length;
  });
}

function localMonth(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function relocationEnds(note: string) {
  const match = /^(.+?)\s*→\s*([A-Za-z0-9]+)/.exec(note.trim());
  if (!match) return null;
  return { from: match[1].trim().toUpperCase(), to: match[2].trim().toUpperCase() };
}

function palletLabel(note: string) {
  const match = /^Paleta (\d+)\/(\d+)/.exec(note.trim());
  if (!match) return null;
  const numero = Number(match[1]);
  const total = Number(match[2]);
  if (numero > total) return cifrasPaleta(numero);
  return `${cifrasPaleta(numero)} de ${total}`;
}

function slotRelation(movement: Movement, id: string) {
  const here = movement.locationId.toUpperCase() === id;
  if (movement.type === "reubicacion") {
    const ends = relocationEnds(movement.note);
    const from = ends?.from ?? "";
    const to = (ends?.to ?? movement.locationId).toUpperCase();
    if (from === id && to !== id) return "left" as const;
    if (to === id || here) return "arrived" as const;
    return null;
  }
  if (!here) return null;
  if (movement.type === "entrada") return "arrived" as const;
  if (movement.type === "salida") return "left" as const;
  if (movement.type === "bloqueo" || movement.type === "desbloqueo") return "notice" as const;
  return null;
}

export async function getSlotHistory(rawId: string) {
  const id = rawId.trim().toUpperCase();
  if (!parseLocation(id)) return null;
  const db = await readDb();
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const products = productMap(db);
  const palletByLot = new Map<string, string>();
  for (const movement of db.movements) {
    if (movement.type !== "entrada" || !movement.lotId) continue;
    const label = palletLabel(movement.note);
    if (!label) continue;
    const key = `${movement.lotId}|${movement.units}|${movement.weight}`;
    const previous = palletByLot.get(key);
    palletByLot.set(key, previous && previous !== label ? "" : label);
  }
  const stays: SlotStay[] = [];
  const notices: SlotNotice[] = [];
  const relevant = db.movements
    .map((movement) => ({ movement, relation: slotRelation(movement, id) }))
    .filter((item) => item.relation != null)
    .sort((a, b) => a.movement.createdAt.localeCompare(b.movement.createdAt) || a.movement.id.localeCompare(b.movement.id));
  for (const item of relevant) {
    const movement = item.movement;
    const relation = item.relation;
    if (relation === "notice") {
      if (movement.type !== "bloqueo" && movement.type !== "desbloqueo") continue;
      notices.push({
        id: movement.id,
        createdAt: movement.createdAt,
        month: localMonth(movement.createdAt),
        kind: movement.type,
        note: movement.note,
      });
      continue;
    }
    if (!movement.lotId) continue;
    const lot = lots.get(movement.lotId);
    const product = lot ? products.get(lot.productId) : undefined;
    if (relation === "arrived") {
      const month = localMonth(movement.createdAt);
      stays.push({
        key: movement.id,
        lotId: movement.lotId,
        productCode: product?.code ?? "",
        productName: product?.name ?? "Materia prima",
        unit: product?.unit ?? "unidad",
        measure: medidaDe({ code: product?.code, measure: lot?.measure }),
        documentRef: nombreProveedor(lot),
        palletLabel: movement.type === "entrada" ? palletLabel(movement.note) : palletByLot.get(`${movement.lotId}|${movement.units}|${movement.weight}`) || null,
        arrivedAt: movement.createdAt,
        knownArrival: true,
        arrival: movement.type === "reubicacion" ? "reubicacion" : "entrada",
        fromLocation: movement.type === "reubicacion" ? (relocationEnds(movement.note)?.from ?? null) : null,
        units: movement.units,
        weight: movement.weight,
        steps: [],
        status: "presente",
        leftAt: null,
        leftTo: null,
        months: [month],
      });
      continue;
    }
    let stay = [...stays].reverse().find((row) => row.lotId === movement.lotId && row.status === "presente");
    if (!stay) {
      const month = localMonth(movement.createdAt);
      stay = {
        key: movement.id,
        lotId: movement.lotId,
        productCode: product?.code ?? "",
        productName: product?.name ?? "Materia prima",
        unit: product?.unit ?? "unidad",
        measure: medidaDe({ code: product?.code, measure: lot?.measure }),
        documentRef: nombreProveedor(lot),
        palletLabel: palletByLot.get(`${movement.lotId}|${movement.units}|${movement.weight}`) || null,
        arrivedAt: movement.createdAt,
        knownArrival: false,
        arrival: "entrada",
        fromLocation: null,
        units: movement.units,
        weight: movement.weight,
        steps: [],
        status: "presente",
        leftAt: null,
        leftTo: null,
        months: [month],
      };
      stays.push(stay);
    }
    const moved = movement.type === "reubicacion";
    const ends = moved ? relocationEnds(movement.note) : null;
    const sent = stay.steps.reduce((sum, step) => sum + step.units, 0);
    const remaining = stay.units - sent - movement.units;
    const sigueOcupada = !moved && movement.note.includes(NOTA_SIGUE_OCUPADA);
    const freed = !moved && (remaining <= 0 || sigueOcupada || /liberada/i.test(movement.note));
    stay.steps.push({
      createdAt: movement.createdAt,
      kind: moved ? "reubicacion" : "salida",
      units: movement.units,
      weight: movement.weight,
      freed,
      ...(sigueOcupada ? { sigueOcupada } : {}),
      toLocation: moved ? (ends?.to ?? movement.locationId) : null,
    });
    const month = localMonth(movement.createdAt);
    if (!stay.months.includes(month)) stay.months.push(month);
    if (moved) {
      stay.status = "reubicada";
      stay.leftAt = movement.createdAt;
      stay.leftTo = ends?.to ?? movement.locationId;
    } else if (freed) {
      stay.status = "salida";
      stay.leftAt = movement.createdAt;
    }
  }
  stays.sort((a, b) => b.arrivedAt.localeCompare(a.arrivedAt) || b.key.localeCompare(a.key));
  notices.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  return { id, stays, notices };
}

export async function getExpirations() {
  const rows = lotRows(await readDb()).filter((row) => row.unitsAvailable > 0);
  return {
    expired: rows.filter((row) => row.status === "vencido"),
    soon: rows.filter((row) => row.status === "por-vencer"),
    later: rows.filter((row) => row.status === "vigente"),
  };
}

export async function getProductCatalog() {
  const db = await readDb();
  return [...db.products]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((product) => ({
      ...product,
      lots: db.lots.filter((lot) => lot.productId === product.id).length,
    }));
}

export async function listUnavailable() {
  const db = await readDb();
  return [...occupiedSet(db), ...blockedSet(db)];
}

export async function listOcupacion() {
  const db = await readDb();
  return {
    occupied: [...occupiedSet(db)].sort(),
    blocked: [...blockedSet(db)].sort(),
  };
}

export async function listHostSlots() {
  const db = await readDb();
  return [...new Set(db.stocks.filter((stock) => stock.units > 0 && stock.shared !== true && parseLocation(stock.locationId)).map((stock) => stock.locationId))].sort();
}

export async function getMap(rack: number) {
  const db = await readDb();
  const safeRack = rack >= 1 && rack <= RACK_COUNT ? rack : 1;
  const occupied = occupiedSet(db);
  const blocked = blockedSet(db);
  const reasons = new Map(db.blocks.map((block) => [block.locationId, block.reason]));
  const stockByLocation = new Map<string, Stock[]>();
  for (const stock of db.stocks) {
    if (stock.units <= 0) continue;
    const group = stockByLocation.get(stock.locationId) ?? [];
    group.push(stock);
    stockByLocation.set(stock.locationId, group);
  }
  const lots = new Map(db.lots.map((lot) => [lot.id, lot]));
  const products = productMap(db);
  const today = todayISO();
  const levelNames: Record<Level, string> = {
    A: "Nivel A · piso",
    B: "Nivel B",
    C: "Nivel C",
    D: "Nivel D",
  };
  const levels = LEVELS.map((level) => ({
    level,
    name: levelNames[level],
    cells: Array.from({ length: DEPTH_COUNT }, (_, index): MapCell => {
      const depth = index + 1;
      const id = locationId(safeRack, level, depth);
      const group = stockByLocation.get(id) ?? [];
      const stock = group.find((item) => item.shared !== true) ?? group[0];
      const lot = stock ? lots.get(stock.lotId) : undefined;
      const product = lot ? products.get(lot.productId) : undefined;
      if (stock && lot && product) {
        const shares = group
          .filter((item) => item.id !== stock.id)
          .flatMap((item) => {
            const shareLot = lots.get(item.lotId);
            const shareProduct = shareLot ? products.get(shareLot.productId) : undefined;
            if (!shareLot || !shareProduct) return [];
            return [{
              stockId: item.id,
              lotId: shareLot.impreso ?? shareLot.id,
              productCode: shareProduct.code,
              productName: shareProduct.name,
              units: item.units,
              allergen: loteEsAlergeno(shareLot, shareProduct),
              companera: Boolean(stock.grupoId && item.grupoId === stock.grupoId),
            }];
          });
        return {
          id,
          level,
          depth,
          state: "ocupado",
          lotId: lot.id,
          productCode: product.code,
          units: stock.units,
          status: lotStatus(stock.units, lot.expiresAt, today),
          reason: null,
          stockId: stock.id,
          allergen: loteEsAlergeno(lot, product),
          shared: stock.shared === true,
          retenido: loteRetenido(lot) || group.some((item) => loteRetenido(lots.get(item.lotId))),
          shares,
        };
      }
      const reason = reasons.get(id);
      if (reason) {
        return { id, level, depth, state: "bloqueado", lotId: null, stockId: null, productCode: null, units: null, status: null, reason };
      }
      return { id, level, depth, state: "libre", lotId: null, stockId: null, productCode: null, units: null, status: null, reason: null };
    }),
  }));
  return {
    rack: safeRack,
    levels,
    capacity: capacityFromSets(occupied, blocked),
    totales: totalesMedida(db),
    rackCapacity: capacityForRack(safeRack, occupied, blocked),
    rackTotales: totalesMedida(db, safeRack),
    racks: rackSummaries(occupied, blocked),
    suggestion: firstFree(occupied, blocked),
    slotCount: RACK_SLOTS,
  };
}

export function createProduct(input: { code: string; name: string; unit: string; allergen?: boolean; packaging?: boolean; packagingMeasure?: "m" | "u" }) {
  return update((db) => {
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    const unit = input.unit.trim();
    if (!/^[A-Z0-9-]{2,20}$/.test(code)) fail("El código usa letras, números y guiones, de 2 a 20 caracteres.");
    if (name.length < 2 || name.length > 80) fail("Indica el nombre del producto.");
    if (unit.length < 1 || unit.length > 20) fail("Indica la unidad, por ejemplo saco, caja o paquete.");
    if (db.products.some((product) => product.code === code)) fail("Ya existe un producto con ese código.");
    const empaque = input.packaging === true;
    if (empaque && input.packagingMeasure !== "m" && input.packagingMeasure !== "u") {
      fail("Indica si el material de empaque se recibe en metros o en unidades.");
    }
    const product: Product = {
      id: nextId(db, "PRD"),
      code,
      name,
      unit,
      allergen: input.allergen === true || nombreEsAisladoDeSoya(name),
      packaging: empaque,
      measure: empaque ? input.packagingMeasure : "kg",
    };
    db.products.push(product);
    db.retirados = db.retirados.filter((item) => item !== code);
    return product;
  });
}

export function deleteProduct(productId: string) {
  return update((db) => {
    const product = db.products.find((item) => item.id === productId);
    if (!product) fail("No se encontró el producto.");
    if (db.lots.some((lot) => lot.productId === product.id)) fail("Esa materia prima tiene recepciones. No se puede eliminar.");
    db.products = db.products.filter((item) => item.id !== product.id);
    if (!db.retirados.includes(product.code)) db.retirados.push(product.code);
    return product;
  });
}

function supplierName(name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 2 || clean.length > 120) fail("Indica el nombre del proveedor.");
  return clean;
}

export async function listSuppliers() {
  const db = await readDb();
  return [...db.suppliers].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function createSupplier(input: { name: string }) {
  return update((db) => {
    const name = supplierName(input.name);
    if (db.suppliers.some((supplier) => foldName(supplier.name) === foldName(name))) fail("Ya existe un proveedor con ese nombre.");
    const supplier = { id: nextId(db, "PRV"), name };
    db.suppliers.push(supplier);
    return supplier;
  });
}

export function updateSupplier(input: { id: string; name: string }) {
  return update((db) => {
    const supplier = db.suppliers.find((item) => item.id === input.id);
    if (!supplier) fail("No se encontró el proveedor.");
    const name = supplierName(input.name);
    if (db.suppliers.some((item) => item.id !== supplier.id && foldName(item.name) === foldName(name))) fail("Ya existe un proveedor con ese nombre.");
    supplier.name = name;
    return supplier;
  });
}

export function deleteSupplier(supplierId: string) {
  return update((db) => {
    const supplier = db.suppliers.find((item) => item.id === supplierId);
    if (!supplier) fail("No se encontró el proveedor.");
    db.suppliers = db.suppliers.filter((item) => item.id !== supplier.id);
    return supplier;
  });
}

export function setProductAllergen(_input?: { productId: string; allergen: boolean }) {
  return update(() => {
    fail("El alérgeno solo se indica al crear el producto.");
  });
}

export async function readDbSnapshot(): Promise<Database> {
  return readDb();
}

export function marcarAlergenoPorCodigo(code: string, allergen: boolean) {
  const key = code.trim().toUpperCase();
  return update((db) => {
    const product = db.products.find((item) => item.code.toUpperCase() === key);
    if (!product) fail(`No se encontró el producto ${key}.`);
    product.allergen = allergen;
    let lots = 0;
    for (const lot of db.lots) {
      if (lot.productId !== product.id) continue;
      lot.allergen = allergen;
      lots += 1;
    }
    return { code: product.code, allergen, lots };
  });
}

function purgarProductoEnDb(db: Database, code: string) {
  const key = code.trim().toUpperCase();
  const product = db.products.find((item) => item.code.toUpperCase() === key);
  if (!product) return { code: key, removed: false, lots: 0, stocks: 0 };
  const lotIds = new Set(db.lots.filter((lot) => lot.productId === product.id).map((lot) => lot.id));
  const stockIds = new Set(db.stocks.filter((stock) => lotIds.has(stock.lotId)).map((stock) => stock.id));
  const stocksRemoved = stockIds.size;
  db.stocks = db.stocks.filter((stock) => !lotIds.has(stock.lotId));
  db.exitRequests = db.exitRequests.filter((item) => !stockIds.has(item.stockId) && !lotIds.has(item.lotId));
  db.partialLabels = db.partialLabels.filter((item) => !lotIds.has(item.lotId));
  db.labels = db.labels.filter((label) => !lotIds.has(label.lotId));
  db.movements = db.movements.filter((movement) => !movement.lotId || !lotIds.has(movement.lotId));
  const lots = lotIds.size;
  db.lots = db.lots.filter((lot) => !lotIds.has(lot.id));
  db.products = db.products.filter((item) => item.id !== product.id);
  if (!db.retirados.includes(product.code)) db.retirados.push(product.code);
  return { code: product.code, removed: true, lots, stocks: stocksRemoved };
}

export function purgarProductoPorCodigo(code: string) {
  return update((db) => purgarProductoEnDb(db, code));
}

export function purgarLote(rawId: string) {
  const key = rawId.trim().toUpperCase();
  return update((db) => {
    const lot = db.lots.find((item) => item.id.toUpperCase() === key);
    if (!lot) fail(`No se encontró el lote ${key}.`);
    const stocks = db.stocks.filter((stock) => stock.lotId === lot.id);
    const locations = [...new Set(stocks.map((stock) => stock.locationId))].sort();
    const stockIds = new Set(stocks.map((stock) => stock.id));
    db.stocks = db.stocks.filter((stock) => stock.lotId !== lot.id);
    db.exitRequests = db.exitRequests.filter((item) => item.lotId !== lot.id && !stockIds.has(item.stockId));
    db.partialLabels = db.partialLabels.filter((item) => item.lotId !== lot.id);
    db.labels = db.labels.filter((label) => label.lotId !== lot.id);
    db.movements = db.movements.filter((movement) => movement.lotId !== lot.id);
    db.lots = db.lots.filter((item) => item.id !== lot.id);
    const stillTaken = locations.filter((id) => db.stocks.some((stock) => stock.locationId === id && stock.units > 0));
    return {
      lotId: lot.id,
      stocks: stocks.length,
      locations,
      freed: locations.filter((id) => !stillTaken.includes(id)),
      shared: stillTaken,
    };
  });
}

function alcanceEliminacion(db: Database, lot: Lot) {
  const stocks = db.stocks.filter((stock) => stock.lotId === lot.id && stock.units > 0);
  const locations = [...new Set(stocks.map((stock) => stock.locationId))].sort();
  const stockIds = new Set(db.stocks.filter((stock) => stock.lotId === lot.id).map((stock) => stock.id));
  const grupos = new Set(stocks.flatMap((stock) => (stock.grupoId ? [stock.grupoId] : [])));
  const lots = new Map(db.lots.map((item) => [item.id, item]));
  const products = productMap(db);
  const otros = new Map<string, Set<string>>();
  for (const stock of db.stocks) {
    if (stock.lotId === lot.id || stock.units <= 0) continue;
    const mismoCasillero = !esPasillo(stock.locationId) && locations.includes(stock.locationId);
    if (!mismoCasillero && !(stock.grupoId && grupos.has(stock.grupoId))) continue;
    const otro = lots.get(stock.lotId);
    const product = otro ? products.get(otro.productId) : undefined;
    const nombre = `${otro?.impreso ?? stock.lotId}${product ? ` · ${product.code} ${product.name}` : ""}`;
    if (!otros.has(nombre)) otros.set(nombre, new Set());
    otros.get(nombre)!.add(stock.locationId);
  }
  return {
    stocks,
    stockIds,
    locations,
    racks: locations.filter((id) => !esPasillo(id)),
    pasillo: stocks.filter((stock) => esPasillo(stock.locationId)).length,
    salidasPendientes: db.exitRequests.filter((item) => item.status === "pendiente" && (item.lotId === lot.id || stockIds.has(item.stockId))).length,
    etiquetasParciales: db.partialLabels.filter((item) => item.lotId === lot.id).length,
    movimientos: db.movements.filter((movement) => movement.lotId === lot.id).length,
    impresiones: (db.impresiones ?? []).filter((item) => item.lotId === lot.id).length,
    otrosLotes: [...otros].map(([nombre, lugares]) => ({ nombre, ubicaciones: [...lugares].sort() })),
  };
}

export async function getResumenEliminacionLote(rawId: string) {
  const key = rawId.trim().toUpperCase();
  const db = await readDb();
  const lot = db.lots.find((item) => item.id.toUpperCase() === key);
  if (!lot) return null;
  const alcance = alcanceEliminacion(db, lot);
  return {
    lotId: lot.id,
    loteVisible: lot.impreso ?? lot.id,
    paletas: alcance.stocks.length,
    ubicaciones: alcance.locations,
    casilleros: alcance.racks.length,
    paletasPasillo: alcance.pasillo,
    salidasPendientes: alcance.salidasPendientes,
    etiquetasParciales: alcance.etiquetasParciales,
    movimientos: alcance.movimientos,
    impresiones: alcance.impresiones,
    otrosLotes: alcance.otrosLotes,
  };
}

export function eliminarLote(input: { lotId: string; confirmacion: string; motivo: string; actor: { nombre: string; rango: string } }) {
  const key = input.lotId.trim().toUpperCase();
  const motivo = input.motivo.trim().replace(/\s+/g, " ");
  return update((db) => {
    if (input.actor.rango !== "administrador") fail("Solo el administrador puede eliminar un lote.");
    const lot = db.lots.find((item) => item.id.toUpperCase() === key);
    if (!lot) fail(`No se encontró el lote ${key}.`);
    const visible = lot.impreso ?? lot.id;
    const escrito = input.confirmacion.trim().toUpperCase();
    if (escrito !== visible.toUpperCase() && escrito !== lot.id.toUpperCase()) fail(`Escribe el número de lote exacto (${visible}) para confirmar.`);
    if (motivo.length < 5) fail("Escribe el motivo de la eliminación.");
    const alcance = alcanceEliminacion(db, lot);
    const product = db.products.find((item) => item.id === lot.productId);
    db.stocks = db.stocks.filter((stock) => stock.lotId !== lot.id);
    db.exitRequests = db.exitRequests.filter((item) => item.lotId !== lot.id && !alcance.stockIds.has(item.stockId));
    db.partialLabels = db.partialLabels.filter((item) => item.lotId !== lot.id);
    db.labels = db.labels.filter((label) => label.lotId !== lot.id);
    db.movements = db.movements.filter((movement) => movement.lotId !== lot.id);
    db.impresiones = (db.impresiones ?? []).filter((item) => item.lotId !== lot.id);
    db.lots = db.lots.filter((item) => item.id !== lot.id);
    const actor = input.actor.nombre.trim().replace(/\s+/g, " ") || "Administrador";
    const paletas = alcance.stocks.length === 1 ? "1 paleta" : `${alcance.stocks.length} paletas`;
    pushMovement(db, {
      type: "eliminacion",
      lotId: null,
      locationId: "",
      units: 0,
      weight: 0,
      note: `Lote ${visible}${product ? ` (${product.code} ${product.name})` : ""} eliminado por ${actor}. ${paletas}${alcance.locations.length ? ` en ${alcance.locations.map((id) => (esPasillo(id) ? etiquetaPasillo(id) : id)).join(", ")}` : ""}. Motivo: ${motivo.slice(0, 300)}`,
      createdAt: new Date().toISOString(),
    });
    return { lotId: lot.id, loteVisible: visible, paletas: alcance.stocks.length, ubicaciones: alcance.locations };
  });
}

const DEMO_MATERIA_PRIMA = /^MP-\d{4}$/;

export function sincronizarCatalogoCodigosGp(filas: FilaCodigoGp[]) {
  return update((db) => {
    const retirados: string[] = [];
    for (const product of [...db.products]) {
      if (product.code === "MP-0216" || DEMO_MATERIA_PRIMA.test(product.code)) {
        const purgado = purgarProductoEnDb(db, product.code);
        if (purgado.removed) retirados.push(product.code);
      }
    }
    let creados = 0;
    let actualizados = 0;
    let alergenos = 0;
    const byCode = new Map(db.products.map((product) => [product.code.toUpperCase(), product]));
    for (const fila of filas) {
      const code = fila.code.toUpperCase();
      let product = byCode.get(code);
      const packaging = fila.packaging;
      const measure = packaging ? medidaEmpaquePorNombre(fila.name) : ("kg" as const);
      const unit = unidadPorDefecto(packaging, measure);
      if (!product) {
        const allergen = fila.allergen || productoEsAlergeno({ name: fila.name });
        product = {
          id: nextId(db, "PRD"),
          code,
          name: fila.name,
          unit,
          allergen,
          packaging,
          measure,
        };
        db.products.push(product);
        byCode.set(code, product);
        db.retirados = db.retirados.filter((item) => item !== code);
        creados += 1;
        if (allergen) alergenos += 1;
        continue;
      }
      product.name = fila.name;
      product.packaging = packaging;
      product.measure = measure;
      if (!product.unit?.trim()) product.unit = unit;
      const marcar = fila.allergen || productoEsAlergeno({ name: fila.name, allergen: product.allergen });
      if (product.allergen === true) product.allergen = true;
      else if (marcar) {
        product.allergen = true;
        alergenos += 1;
      }
      for (const lot of db.lots) {
        if (lot.productId === product.id && product.allergen === true) lot.allergen = true;
      }
      actualizados += 1;
    }
    return { creados, actualizados, alergenos, demosRetirados: retirados, totalLista: filas.length, catalogo: db.products.length };
  });
}

export function sincronizarCatalogoDesdeArchivoGp(archivo: string) {
  const filas = leerFilasCodigosGp(archivo);
  return sincronizarCatalogoCodigosGp(filas);
}

export function aplicarAjusteHarinaCatalogo() {
  return update((db) => {
    const key = "MPCM01039";
    const product = db.products.find((item) => item.code.toUpperCase() === key);
    if (!product) fail(`No se encontró el producto ${key}.`);
    product.allergen = true;
    let lots = 0;
    let ultimoLote: string | null = null;
    let ultimaRecepcion = "";
    for (const lot of db.lots) {
      if (lot.productId !== product.id) continue;
      lot.allergen = true;
      lots += 1;
      if (!ultimoLote || lot.createdAt > ultimaRecepcion) {
        ultimoLote = lot.id;
        ultimaRecepcion = lot.createdAt;
      }
    }
    const purgado = purgarProductoEnDb(db, "MP-0042");
    return { marcado: { code: product.code, lots, ultimoLote }, purgado };
  });
}

export function setProductPackaging(_input?: { productId: string; packaging: boolean }) {
  return update(() => {
    fail("El material de empaque solo se indica al crear el producto.");
  });
}

function assignChosen(occupied: Set<string>, blocked: Set<string>, locations: string[]) {
  const seen = new Set<string>();
  const slots: { locationId: string; temporary: boolean }[] = [];
  for (const raw of locations) {
    const id = raw.trim().toUpperCase();
    const pasillo = parsePasillo(id);
    if (pasillo != null) {
      slots.push({ locationId: pasillo === 0 ? PASILLO : id, temporary: true });
      continue;
    }
    if (seen.has(id)) fail(`La ubicación ${id} está repetida.`);
    seen.add(id);
    if (!parseLocation(id)) fail("Hay una ubicación que no existe en el mapa.");
    if (occupied.has(id)) fail(`La ubicación ${id} ya tiene un lote.`);
    if (blocked.has(id)) fail(`La ubicación ${id} está bloqueada.`);
    slots.push({ locationId: id, temporary: false });
    occupied.add(id);
  }
  const generico = slots.some((slot) => slot.locationId === PASILLO);
  if (generico && firstFree(occupied, blocked)) fail("Todavía hay ubicaciones libres. El pasillo se usa cuando los racks llegan al máximo.");
  return slots;
}

function lugarSobrante(raw: string, slots: { locationId: string }[], yaOcupado: Set<string>, blocked: Set<string>) {
  const share = raw.trim().toUpperCase();
  if (esPasillo(share)) {
    if (parsePasillo(share) === 0) fail("Elige un pasillo del 1 al 9 para el sobrante.");
    return { locationId: share, temporary: true };
  }
  if (!parseLocation(share)) fail("Elige dónde se guarda el sobrante.");
  if (blocked.has(share)) fail(`La ubicación ${share} está bloqueada.`);
  const comparte = slots.some((slot) => slot.locationId === share) || yaOcupado.has(share);
  if (!comparte) yaOcupado.add(share);
  return { locationId: share, temporary: false };
}

function lugaresDeSobrantes(
  riders: { units: number; weightPerUnit: number; weight: number }[],
  exceptions: { count: number; location?: string | null }[],
  riderLocation: string | null | undefined,
  slots: { locationId: string }[],
  yaOcupado: Set<string>,
  blocked: Set<string>,
) {
  const ceros = exceptions.filter((row) => row.count === 0);
  const fallback = (riderLocation ?? "").trim().toUpperCase();
  return riders.map((sobrante, index) => {
    const elegida = (ceros[index]?.location ?? "").trim().toUpperCase() || fallback;
    return { ...sobrante, ...lugarSobrante(elegida, slots, yaOcupado, blocked) };
  });
}

function exigirParciales(locations: string[], desde: number | null) {
  if (desde == null) return;
  const mala = ubicacionParcialInvalida(locations, desde);
  if (mala) fail(avisoUbicacionParcial(mala));
}

function assignPallets(occupied: Set<string>, blocked: Set<string>, count: number, requestedId: string | null, parcialDesde: number | null = null) {
  const slots: { locationId: string; temporary: boolean }[] = [];
  if (requestedId === PASILLO) {
    if (firstFree(occupied, blocked)) fail("Todavía hay ubicaciones libres. El pasillo se usa cuando los racks llegan al máximo.");
    for (let index = 0; index < count; index += 1) slots.push({ locationId: PASILLO, temporary: true });
    return slots;
  }
  if (requestedId) {
    if (!parseLocation(requestedId)) fail("Esa ubicación no existe en el mapa.");
    if (occupied.has(requestedId)) fail(`La ubicación ${requestedId} ya tiene un lote.`);
    if (blocked.has(requestedId)) fail(`La ubicación ${requestedId} está bloqueada.`);
    slots.push({ locationId: requestedId, temporary: false });
    occupied.add(requestedId);
  }
  while (slots.length < count) {
    const parcial = parcialDesde != null && slots.length >= parcialDesde;
    const next = parcial ? firstFreeOn(occupied, blocked, ["A", "B"]) : firstFree(occupied, blocked);
    if (!next) {
      slots.push({ locationId: PASILLO, temporary: true });
      continue;
    }
    slots.push({ locationId: next, temporary: false });
    occupied.add(next);
  }
  return slots;
}

export function receive(input: ReceiveInput) {
  return update((db) => receiveEnDb(db, input));
}

function receiveEnDb(db: Database, input: ReceiveInput) {
  const product = db.products.find((item) => item.id === input.productId);
  if (!product) fail("Elige un producto del catálogo.");
  const measure = medidaDe(product);
  if (!(input.totalKg > 0) || input.totalKg > 100000000) {
    fail(
      measure === "m"
        ? "Los metros totales tienen que ser mayores que cero."
        : measure === "u"
          ? "Las unidades totales tienen que ser mayores que cero."
          : "Los kilos totales tienen que ser mayores que cero.",
    );
  }
  const plan = planReception({
    palletCount: input.palletCount,
    unitsPerPallet: input.unitsPerPallet,
    weightPerUnit: input.weightPerUnit,
    packaging: product.packaging === true,
    measure,
    exceptions: input.exceptions ?? [],
  });
  if (!plan.ok) fail(plan.error);
  if (!sameWeight(plan.totalKg, input.totalKg)) fail(weightGapMessage(plan.totalKg, input.totalKg, measure));
  const sinVence = sinVencimiento(input.expiresAt);
  if (!isISODate(input.receivedAt) || (!sinVence && !isISODate(input.expiresAt))) fail("Revisa las fechas de recepción y vencimiento.");
  if (sinVence && product.packaging !== true) fail("Solo el material de empaque puede registrarse sin fecha de vencimiento.");
  const today = todayISO();
  if (input.receivedAt > today) fail("La fecha de recepción no puede ser futura.");
  if (!sinVence && input.expiresAt < input.receivedAt) fail("El vencimiento es anterior a la recepción.");
  const documentRef = input.documentRef.trim();
  let proveedor = "";
  if (input.supplierId) {
    const supplier = db.suppliers.find((item) => item.id === input.supplierId);
    if (!supplier) fail("Elige un proveedor del catálogo.");
    proveedor = supplier.name;
  } else if (documentRef) proveedor = documentRef;
  const referencia = proveedor || documentRef;
  if (referencia.length > 120) fail("El nombre del proveedor es demasiado largo.");
  if (input.mode !== "auto" && input.mode !== "manual" && input.mode !== "pasillo" && input.mode !== "slots") fail("No se indicó cómo ubicar el lote.");

  const previo = input.reemplaza?.trim()
    ? db.lots.find((item) => item.id.toUpperCase() === input.reemplaza!.trim().toUpperCase())
    : undefined;
  if (input.reemplaza?.trim() && !previo) fail("No se encontró la recepción que quieres editar.");
  if (previo) {
    if (db.movements.some((movement) => movement.lotId === previo.id && movement.type === "salida")) {
      fail("Esta recepción ya tiene salidas. No se puede editar.");
    }
    if (db.exitRequests.some((item) => item.lotId === previo.id && item.status === "pendiente")) {
      fail("Hay una salida de este lote en la bandeja. Resuélvela antes de editar.");
    }
    if (db.partialLabels.some((item) => item.lotId === previo.id)) fail("Esta recepción ya tiene una salida parcial. No se puede editar.");
    if (!db.stocks.some((stock) => stock.lotId === previo.id && stock.units > 0 && stock.shared !== true)) {
      fail("Esta recepción ya no tiene paletas.");
    }
  }
  const numeroRecepcion = validarNumeroRecepcion(db, input.numeroRecepcion, previo);
  const numerosRecepcion = [...(previo?.numerosRecepcion ?? [])];
  if (numeroRecepcion && !numerosRecepcion.includes(numeroRecepcion)) {
    if (numerosRecepcion.length > 0) numerosRecepcion[numerosRecepcion.length - 1] = numeroRecepcion;
    else numerosRecepcion.push(numeroRecepcion);
  }
  const occupied = new Set(occupiedSet(db));
  if (previo) {
    for (const stock of db.stocks) {
      if (stock.lotId === previo.id && stock.units > 0 && parseLocation(stock.locationId)) occupied.delete(stock.locationId);
    }
  }
  const blocked = blockedSet(db);
  let slots: { locationId: string; temporary: boolean }[];
  if (input.mode === "slots") {
    const locations = input.locations ?? [];
    if (locations.length !== plan.pallets.length) fail("Elige un casillero para cada paleta.");
    slots = assignChosen(occupied, blocked, locations);
  } else {
    let requestedId: string | null = null;
    if (input.mode === "pasillo") requestedId = PASILLO;
    if (input.mode === "manual") {
      if (!input.level || input.rack == null || input.depth == null) fail("Completa rack, nivel y profundidad.");
      requestedId = locationId(input.rack, input.level, input.depth);
    }
    slots = assignPallets(occupied, blocked, plan.pallets.length, requestedId, inicioArregloParcial(plan));
  }
  exigirParciales(slots.map((slot) => slot.locationId), inicioArregloParcial(plan));
  const lotId = validarNuevoLot(db, input.lotId, previo?.id);
  const now = new Date().toISOString();
  const paletasPrevias = previo
    ? db.stocks
        .filter((stock) => stock.lotId === previo.id && stock.pallet != null && stock.shared !== true)
        .map((stock) => stock.pallet as number)
        .sort((a, b) => a - b)
    : [];
  if (previo) {
    const stockIds = new Set(db.stocks.filter((stock) => stock.lotId === previo.id).map((stock) => stock.id));
    db.stocks = db.stocks.filter((stock) => stock.lotId !== previo.id);
    db.labels = db.labels.filter((label) => label.lotId !== previo.id);
    db.movements = db.movements.filter((movement) => movement.lotId !== previo.id);
    db.exitRequests = db.exitRequests.filter((item) => item.lotId !== previo.id && !stockIds.has(item.stockId));
    db.partialLabels = db.partialLabels.filter((item) => item.lotId !== previo.id);
    db.lots = db.lots.filter((item) => item.id !== previo.id);
  }
  const palletCount = plan.pallets.length;
  const allergen = productoEsAlergeno(product);
  db.lots.push({
    id: lotId,
    productId: product.id,
    unitsReceived: plan.totalUnits,
    weightPerUnit: input.weightPerUnit,
    palletCount,
    receivedAt: input.receivedAt,
    expiresAt: sinVence ? "N/A" : input.expiresAt,
    documentRef: referencia,
    proveedor: proveedor || undefined,
    lotesReales: lotesRealesDe(input.lotesReales),
    numerosRecepcion: numerosRecepcion.length > 0 ? numerosRecepcion : undefined,
    createdAt: previo?.createdAt ?? now,
    allergen,
    measure,
    liberado: previo ? previo.liberado !== false : input.liberado === true,
  });
  const reservadas = new Set(paletasPrevias);
  plan.pallets.forEach((pallet, index) => {
    const slot = slots[index];
    const number = index < paletasPrevias.length ? paletasPrevias[index] : tomarNumeroPaleta(db, reservadas);
    reservadas.add(number);
    db.stocks.push({
      id: nextId(db, "ST"),
      lotId,
      locationId: slot.locationId,
      units: pallet.units,
      temporary: slot.temporary,
      pallet: number,
      weightPerUnit: pallet.weightPerUnit,
    });
    pushMovement(db, {
      type: "entrada",
      lotId,
      locationId: slot.locationId,
      units: pallet.units,
      weight: pallet.weight,
      note: `${previo ? "Corrección · " : ""}${allergen ? `Paleta ${number}/${palletCount} · Alérgeno` : `Paleta ${number}/${palletCount}`}`,
      createdAt: now,
    });
    rememberLabel(db, {
      lotId,
      locationId: slot.locationId,
      createdAt: now,
      pallet: number,
      palletCount,
      units: pallet.units,
      weightPerUnit: pallet.weightPerUnit,
    });
  });
  if (plan.riders.length > 0) {
    if (!product.packaging) fail("Solo el material de empaque puede registrar un sobrante sin paleta.");
    const lugares = lugaresDeSobrantes(plan.riders, input.exceptions ?? [], input.riderLocation, slots, occupied, blocked);
    for (const sobrante of lugares) {
      db.stocks.push({
        id: nextId(db, "ST"),
        lotId,
        locationId: sobrante.locationId,
        units: sobrante.units,
        temporary: sobrante.temporary,
        shared: true,
        weightPerUnit: sobrante.weightPerUnit,
      });
      pushMovement(db, {
        type: "entrada",
        lotId,
        locationId: sobrante.locationId,
        units: sobrante.units,
        weight: sobrante.weight,
        note: "Sobrante de empaque",
        createdAt: now,
      });
      rememberLabel(db, {
        lotId,
        locationId: sobrante.locationId,
        createdAt: now,
        units: sobrante.units,
        weightPerUnit: sobrante.weightPerUnit,
        shared: true,
      });
    }
  }
  return { lotId, locationId: slots[0].locationId, temporary: slots[0].temporary, pallets: palletCount, allergen };
}

function resolveQrStock(db: Database, qr: string) {
  let parsed: { lotId: string; locationId: string | null; pallet: number | null };
  try {
    parsed = parseLotQr(qr);
  } catch (error) {
    fail(error instanceof Error ? error.message : "El QR no se pudo leer.");
  }
  const matches = db.stocks.filter((item) => item.units > 0 && item.lotId.toUpperCase() === parsed.lotId);
  if (parsed.pallet === 0) {
    const riders = matches.filter((item) => item.shared === true);
    const atPrintedSlot = parsed.locationId ? riders.find((item) => item.locationId.toUpperCase() === parsed.locationId) : undefined;
    if (atPrintedSlot) return atPrintedSlot;
    if (riders.length === 1) return riders[0];
    fail(parsed.locationId ? `No hay sobrante de ${parsed.lotId} en ${parsed.locationId}.` : `No hay sobrante de ${parsed.lotId}.`);
  }
  if (parsed.pallet != null) {
    const byPallet = matches.filter((item) => item.pallet === parsed.pallet);
    const atPrintedSlot = parsed.locationId
      ? byPallet.find((item) => item.locationId.toUpperCase() === parsed.locationId)
      : undefined;
    if (atPrintedSlot) return atPrintedSlot;
    if (byPallet.length === 1) return byPallet[0];
    if (byPallet.length > 1) fail("Hay varias paletas con ese número. Usa la etiqueta con la ubicación.");
    fail(
      parsed.locationId
        ? `No hay saldo de la paleta ${parsed.pallet} de ${parsed.lotId} en ${parsed.locationId}.`
        : `No hay saldo de la paleta ${parsed.pallet} de ${parsed.lotId}.`,
    );
  }
  const located = parsed.locationId ? matches.filter((item) => item.locationId.toUpperCase() === parsed.locationId) : matches;
  if (located.length === 1) return located[0];
  if (located.length === 0 && parsed.locationId && matches.length === 1) return matches[0];
  if (located.length === 0) {
    fail(parsed.locationId ? `No hay saldo de ${parsed.lotId} en ${parsed.locationId}.` : "Ese lote no tiene saldo para despachar.");
  }
  fail("Hay varias paletas de este lote. Escanea la etiqueta de la paleta.");
}

const NOTA_SIGUE_OCUPADA = "Salió todo el saldo. La ubicación sigue ocupada por otro material.";

function applyDispatch(db: Database, stock: Stock, units: number, destination: ExitDestination | null, observation?: string) {
  const lot = db.lots.find((item) => item.id === stock.lotId);
  if (!lot) fail("No se encontró el lote.");
  exigirSalida(lot, destination);
  const product = db.products.find((item) => item.id === lot.productId);
  const discard = destination === "descarte";
  if (!discard && !sinVencimiento(lot.expiresAt) && lot.expiresAt < todayISO()) fail("Este lote está vencido y no se despacha.");
  if (!(units > 0) || !Number.isFinite(units)) fail(discard ? "Indica cuánto se descarta." : "Indica cuánto sale.");
  const pedidas = round3(units);
  if (pedidas > stock.units + 0.0005) fail("La cantidad supera el saldo de la paleta.");
  const sale = pedidas >= stock.units - 0.0005 ? stock.units : pedidas;
  const location = stock.locationId;
  const pallet = stock.pallet ?? null;
  const weightPerUnit = kgPerUnit(stock, lot);
  const weight = round3(sale * weightPerUnit);
  stock.units = round3(stock.units - sale);
  const freed = stock.units <= 0.0005;
  if (freed) db.stocks = db.stocks.filter((item) => item.id !== stock.id);
  const createdAt = new Date().toISOString();
  const label = destinoLabel(destination);
  let partialLabelId: string | null = null;
  if (!freed && destination && destination !== "descarte") {
    if (!Array.isArray(db.partialLabels)) db.partialLabels = [];
    partialLabelId = nextId(db, "SP");
    const partial: PartialLabel = {
      id: partialLabelId,
      lotId: lot.id,
      locationId: location,
      pallet,
      units: sale,
      weightPerUnit,
      weight,
      movementId: "",
      destination,
      createdAt,
    };
    db.partialLabels.push(partial);
  }
  const motivo = observation?.trim();
  const cierre = freed && !esPasillo(location) && db.stocks.some((item) => item.locationId === location && item.units > 0) ? NOTA_SIGUE_OCUPADA : "Ubicación liberada.";
  const note = !destination
    ? freed
      ? `Salida confirmada. ${cierre}`
      : "Salida confirmada"
    : discard
      ? freed
        ? `Descarte. ${cierre}`
        : lot.measure === "m"
          ? "Descarte. Metros descontados de la paleta."
          : lot.measure === "u"
            ? "Descarte. Unidades descontadas de la paleta."
            : "Descarte. Kilos descontados de la paleta."
      : freed
        ? `${label}. ${cierre}`
        : partialLabelId
          ? `${label}. Etiqueta ${partialLabelId} de salida parcial de la paleta ${pallet ? cifrasPaleta(pallet) + " · " : ""}${location}.`
          : label;
  const nota = motivo ? `${note} Observación: ${motivo}` : note;
  const movementId = pushMovement(db, {
    type: "salida",
    lotId: lot.id,
    locationId: location,
    units: sale,
    weight,
    note: nota,
    createdAt,
    ...(destination ? { destination } : {}),
  });
  if (partialLabelId) {
    const partial = db.partialLabels.find((item) => item.id === partialLabelId);
    if (partial) partial.movementId = movementId;
  }
  return { lotId: lot.id, locationId: location, freed, productId: product?.id ?? lot.productId, units: sale, weight, partialLabelId };
}

export async function previewQrDispatch(qr: string) {
  const db = await readDb();
  const stock = resolveQrStock(db, qr);
  const printedLocationId = parseLotQr(qr).locationId;
  const lot = db.lots.find((item) => item.id === stock.lotId);
  if (!lot) fail("No se encontró el lote.");
  const product = db.products.find((item) => item.id === lot.productId);
  if (!product) fail("No se encontró la materia prima.");
  const ranked = fefoForProduct(db, product.id).find((row) => row.stockId === stock.id);
  const held = pendingUnits(db, stock.id);
  const units = Math.max(0, stock.units - held);
  return {
    qr: qr.trim().toUpperCase(),
    lotId: lot.id,
    locationId: stock.locationId,
    printedLocationId: printedLocationId && printedLocationId !== stock.locationId.toUpperCase() ? printedLocationId : null,
    productId: product.id,
    productCode: product.code,
    productName: product.name,
    unit: product.unit,
    measure: medidaDe(product),
    units,
    weight: round3(units * kgPerUnit(stock, lot)),
    reserved: held > 0,
    weightPerUnit: kgPerUnit(stock, lot),
    pallet: stock.pallet ?? null,
    shared: stock.shared === true,
    expiresAt: lot.expiresAt,
    expired: !sinVencimiento(lot.expiresAt) && lot.expiresAt < todayISO(),
    priority: ranked?.priority ?? null,
    fueraDeFefo: fueraDeFefo(db, stock),
    comparteCasillero: !esPasillo(stock.locationId) && db.stocks.some((item) => item.id !== stock.id && item.locationId === stock.locationId && item.units > 0),
    allergen: loteEsAlergeno(lot, product),
    retenido: loteRetenido(lot),
  };
}

export function dispatchStock(input: { stockId: string; units: number; qr?: string | null; destination?: ExitDestination | null }) {
  return update((db) => {
    const stock = db.stocks.find((item) => item.id === input.stockId && item.units > 0);
    if (!stock) fail("Ese saldo ya no está disponible.");
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot) fail("No se encontró el lote.");
    const qr = input.qr?.trim() ?? "";
    if (qr) {
      const parsed = (() => {
        try {
          return parseLotQr(qr);
        } catch (error) {
          fail(error instanceof Error ? error.message : "El QR no se pudo leer.");
        }
      })();
      if (parsed.lotId !== lot.id.toUpperCase()) fail("El código escaneado no corresponde a este lote.");
      if (parsed.pallet != null && stock.pallet != null && parsed.pallet !== stock.pallet) fail("El QR corresponde a otra paleta.");
      const samePallet = parsed.pallet != null && stock.pallet === parsed.pallet;
      if (parsed.locationId && parsed.locationId !== stock.locationId.toUpperCase() && !samePallet) fail("El QR corresponde a otra ubicación.");
    }
    return applyDispatch(db, stock, input.units, input.destination ?? null);
  });
}

export function dispatchByQr(input: { qr: string; units: number | null; destination?: ExitDestination | null }) {
  return update((db) => {
    const stock = resolveQrStock(db, input.qr);
    const units = input.units ?? (input.destination === "descarte" ? 0 : stock.units);
    return applyDispatch(db, stock, units, input.destination ?? null);
  });
}

export function requestExit(input: { stockId: string; units?: number | null; cantidad?: number | null; destination: ExitDestination; requestedBy: string; qr?: string | null; observation?: string }) {
  return update((db) => {
    const stock = db.stocks.find((item) => item.id === input.stockId && item.units > 0);
    if (!stock) fail("Ese saldo ya no está disponible.");
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot) fail("No se encontró el lote.");
    assertQr(stock, lot.id, input.qr?.trim() ?? "");
    const libre = stock.units - pendingUnits(db, stock.id);
    const units = input.cantidad != null ? unidadesDesdeCantidad(stock, lot, input.cantidad, libre) : input.units;
    if (units == null) fail("Indica cuánto sale.");
    return queueExit(db, stock, units, input.destination, input.requestedBy, input.observation ?? "");
  });
}

export function requestExitByQr(input: { qr: string; units?: number | null; cantidad?: number | null; destination: ExitDestination; requestedBy: string; observation?: string }) {
  return update((db) => {
    const stock = resolveQrStock(db, input.qr);
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot) fail("No se encontró el lote.");
    const libre = stock.units - pendingUnits(db, stock.id);
    if (libre <= 0) fail("Esta paleta ya está en la bandeja de salida.");
    const units = input.cantidad != null ? unidadesDesdeCantidad(stock, lot, input.cantidad, libre) : (input.units ?? libre);
    return queueExit(db, stock, units, input.destination, input.requestedBy, input.observation ?? "");
  });
}

export function decideExit(input: { id: string; decision: "aprobada" | "rechazada"; decidedBy: string }) {
  return update((db) => {
    const request = db.exitRequests.find((item) => item.id === input.id && item.status === "pendiente");
    if (!request) fail("Esa salida ya no está pendiente.");
    const decidedAt = new Date().toISOString();
    const decidedBy = input.decidedBy.trim() || "Calidad";
    const stock = db.stocks.find((item) => item.id === request.stockId && item.units > 0);
    if (input.decision === "rechazada") {
      request.status = "rechazada";
      request.decidedBy = decidedBy;
      request.decidedAt = decidedAt;
      request.devuelta = true;
      return { decision: "rechazada" as const, freed: false, partialLabelId: null as string | null, destination: request.destination, enInventario: stock != null };
    }
    if (!stock || request.units > stock.units + 0.0005) fail("El saldo de esa paleta cambió. Rechaza la solicitud para quitarla de la bandeja.");
    request.status = "aprobada";
    request.decidedBy = decidedBy;
    request.decidedAt = decidedAt;
    const result = applyDispatch(db, stock, request.units, request.destination, request.observation);
    return { decision: "aprobada" as const, freed: result.freed, partialLabelId: result.partialLabelId, destination: request.destination };
  });
}

export async function getExitTray() {
  const db = await readDb();
  const products = productMap(db);
  const view = (item: ExitRequest) => {
    const stock = db.stocks.find((row) => row.id === item.stockId && row.units > 0);
    const lot = db.lots.find((row) => row.id === item.lotId);
    const product = lot ? products.get(lot.productId) : undefined;
    return {
      id: item.id,
      lotId: item.lotId,
      locationId: stock?.locationId ?? item.locationId,
      pallet: stock?.pallet ?? item.pallet,
      units: item.units,
      weight: item.weight,
      destination: item.destination,
      requestedBy: item.requestedBy,
      requestedAt: item.requestedAt,
      status: item.status,
      devuelta: item.devuelta === true,
      decidedBy: item.decidedBy,
      decidedAt: item.decidedAt,
      productCode: product?.code ?? "",
      productName: product?.name ?? "",
      unit: product?.unit ?? "unidad",
      measure: medidaDe({ code: product?.code, measure: lot?.measure }),
      allergen: loteEsAlergeno(lot, product),
      shared: (stock?.shared ?? false) === true,
      observation: item.observation?.trim() ?? "",
      available: stock != null && stock.units >= item.units,
    };
  };
  const pending = db.exitRequests
    .filter((item) => item.status === "pendiente")
    .map(view)
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const recent = db.exitRequests
    .filter((item) => item.status !== "pendiente")
    .map(view)
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
    .slice(0, 8);
  return { pending, recent };
}

export function relocate(input: { stockId: string; mode: "auto" | "manual"; rack: number | null; level: Level | null; depth: number | null; actor?: { nombre: string; rango: string } | null }) {
  return update((db) => {
    const stock = db.stocks.find((item) => item.id === input.stockId && item.units > 0);
    if (!stock) fail("Ese saldo ya no está disponible.");
    exigirMovible(db, stock);
    if (!esPasillo(stock.locationId)) fail("Solo se reubican lotes que están en el pasillo.");
    for (const item of companerasDe(db, stock, stock.locationId)) exigirMovible(db, item);
    const occupied = occupiedSet(db);
    const blocked = blockedSet(db);
    let target: string | null;
    if (input.mode === "auto") {
      target = firstFree(occupied, blocked);
    } else {
      if (!input.level || input.rack == null || input.depth == null) fail("Completa rack, nivel y profundidad.");
      target = locationId(input.rack, input.level, input.depth);
      if (!parseLocation(target)) fail("Esa ubicación no existe en el mapa.");
      if (occupied.has(target)) fail(`La ubicación ${target} ya tiene un lote.`);
      if (blocked.has(target)) fail(`La ubicación ${target} está bloqueada.`);
    }
    if (!target) fail("Los racks siguen al máximo. El lote permanece en el pasillo.");
    const from = stock.locationId;
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot) fail("No se encontró el lote.");
    const now = new Date().toISOString();
    stock.locationId = target;
    stock.temporary = false;
    pushMovement(db, {
      type: "reubicacion",
      lotId: lot.id,
      locationId: target,
      units: stock.units,
      weight: round3(stock.units * kgPerUnit(stock, lot)),
      note: `${from} → ${target}`,
      createdAt: now,
    });
    avisarMovimiento(db, input.actor, from, target);
    moverCompaneras(db, stock, from, target, now);
    return { lotId: lot.id, locationId: target };
  });
}

function companerasDe(db: Database, stock: Stock, from: string) {
  if (!stock.grupoId) return [];
  return db.stocks.filter((item) => item.id !== stock.id && item.units > 0 && item.shared !== true && item.grupoId === stock.grupoId && item.locationId === from);
}

function clavePaletaFisica(stock: Stock) {
  return stock.grupoId && stock.shared !== true ? `${stock.grupoId}|${stock.locationId}` : stock.id;
}

function paletasEnPasillo(db: Database, lotId: string) {
  const key = lotId.trim().toUpperCase();
  const vistas = new Set<string>();
  return db.stocks
    .filter((stock) => stock.units > 0 && stock.shared !== true && stock.lotId.toUpperCase() === key && esPasillo(stock.locationId))
    .sort((a, b) => (a.pallet ?? Number.MAX_SAFE_INTEGER) - (b.pallet ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id))
    .filter((stock) => {
      const clave = clavePaletaFisica(stock);
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    });
}

function moverCompaneras(db: Database, stock: Stock, from: string, target: string, now: string, llevados?: Set<string>) {
  for (const item of companerasDe(db, stock, from)) {
    if (llevados?.has(item.id)) continue;
    const lot = db.lots.find((entry) => entry.id === item.lotId);
    item.locationId = target;
    item.temporary = false;
    llevados?.add(item.id);
    for (const label of db.labels) {
      if (label.lotId === item.lotId && label.pallet != null && label.pallet === item.pallet) label.locationId = target;
    }
    for (const request of db.exitRequests) {
      if (request.stockId === item.id && request.status === "pendiente") request.locationId = target;
    }
    if (!lot) continue;
    pushMovement(db, {
      type: "reubicacion",
      lotId: item.lotId,
      locationId: target,
      units: item.units,
      weight: round3(item.units * kgPerUnit(item, lot)),
      note: `${from} → ${target} · misma paleta`,
      createdAt: now,
    });
  }
}

export async function contextoOrdenPasillo(lotId: string) {
  const db = await readDb();
  const paletas = paletasEnPasillo(db, lotId).length;
  if (paletas === 0) fail("Ese lote ya no está en el pasillo.");
  return { paletas, unavailable: [...occupiedSet(db), ...blockedSet(db)] };
}

export function ordenarDesdePasillo(input: { lotId: string; locations: string[]; actor?: { nombre: string; rango: string } | null }) {
  return update((db) => {
    const hosts = paletasEnPasillo(db, input.lotId);
    if (hosts.length === 0) fail("Ese lote ya no está en el pasillo.");
    for (const host of hosts) {
      exigirMovible(db, host);
      for (const item of companerasDe(db, host, host.locationId)) exigirMovible(db, item);
    }
    const locations = (input.locations ?? []).map((id) => id.trim().toUpperCase()).filter((id) => id.length > 0);
    if (locations.length === 0) fail("Elige al menos un casillero.");
    if (locations.length > hosts.length) fail("Hay más casilleros que paletas en el pasillo.");
    const occupied = occupiedSet(db);
    const blocked = blockedSet(db);
    const seen = new Set<string>();
    for (const id of locations) {
      if (seen.has(id)) fail(`La ubicación ${id} está repetida.`);
      seen.add(id);
      if (!parseLocation(id)) fail("Elige un casillero del rack.");
      if (occupied.has(id)) fail(`La ubicación ${id} ya tiene un lote.`);
      if (blocked.has(id)) fail(`La ubicación ${id} está bloqueada.`);
    }
    const now = new Date().toISOString();
    const llevados = new Set<string>();
    for (let index = 0; index < locations.length; index += 1) {
      const stock = hosts[index];
      const target = locations[index];
      const from = stock.locationId;
      const lot = db.lots.find((item) => item.id === stock.lotId);
      if (!lot) fail("No se encontró el lote.");
      const riders = db.stocks.filter((item) => item.shared === true && item.units > 0 && item.locationId === from && !llevados.has(item.id));
      stock.locationId = target;
      stock.temporary = false;
      occupied.add(target);
      llevados.add(stock.id);
      for (const label of db.labels) {
        if (label.lotId === stock.lotId && label.pallet != null && label.pallet === stock.pallet) label.locationId = target;
      }
      for (const request of db.exitRequests) {
        if (request.stockId === stock.id && request.status === "pendiente") request.locationId = target;
      }
      pushMovement(db, {
        type: "reubicacion",
        lotId: lot.id,
        locationId: target,
        units: stock.units,
        weight: round3(stock.units * kgPerUnit(stock, lot)),
        note: `${from} → ${target}`,
        createdAt: now,
      });
      avisarMovimiento(db, input.actor, from, target);
      moverCompaneras(db, stock, from, target, now, llevados);
      for (const rider of riders) {
        const riderLot = db.lots.find((item) => item.id === rider.lotId);
        rider.locationId = target;
        rider.temporary = false;
        llevados.add(rider.id);
        for (const label of db.labels) {
          if (label.lotId === rider.lotId && label.shared === true && label.locationId === from) label.locationId = target;
        }
        for (const request of db.exitRequests) {
          if (request.stockId === rider.id && request.status === "pendiente") request.locationId = target;
        }
        if (!riderLot) continue;
        pushMovement(db, {
          type: "reubicacion",
          lotId: rider.lotId,
          locationId: target,
          units: rider.units,
          weight: round3(rider.units * kgPerUnit(rider, riderLot)),
          note: `${from} → ${target} · acompaña a la paleta`,
          createdAt: now,
        });
      }
    }
    return { lotId: hosts[0].lotId, moved: locations.length, left: hosts.length - locations.length };
  });
}

export function movePallet(input: { stockId: string; locationId: string; observation?: string; intercambio?: boolean; actor?: { nombre: string; rango: string } | null }) {
  return update((db) => {
    const stock = db.stocks.find((item) => item.id === input.stockId && item.units > 0);
    if (!stock) fail("Ese saldo ya no está disponible.");
    exigirMovible(db, stock);
    if (esPasillo(stock.locationId) || stock.temporary) fail("Las paletas del pasillo se reubican desde el pasillo, no con este cambio.");
    const target = input.locationId.trim().toUpperCase();
    if (esPasillo(target)) fail("El pasillo se elige al recibir. Desde aquí la paleta pasa a un casillero.");
    if (target === stock.locationId) fail("Elige un casillero distinto.");
    if (!parseLocation(target)) fail("Esa ubicación no existe en el mapa.");
    const occupied = occupiedSet(db);
    const blocked = blockedSet(db);
    if (blocked.has(target)) fail(`La ubicación ${target} está bloqueada.`);
    if (stock.shared) {
      const hostThere = db.stocks.some((item) => item.units > 0 && item.shared !== true && item.locationId === target);
      if (!hostThere) fail("El sobrante se guarda sobre una paleta. Elige un casillero que ya esté ocupado.");
    } else if (occupied.has(target)) {
      if (!input.intercambio) fail(`La ubicación ${target} ya tiene un lote.`);
      const nota = (input.observation ?? "").trim().replace(/\s+/g, " ");
      if (nota === "") fail("Indica en la observación por qué se cambia la paleta de casillero.");
      if (nota.length > 240) fail("La observación es demasiado larga.");
      const from = stock.locationId;
      const lot = db.lots.find((item) => item.id === stock.lotId);
      if (!lot) fail("No se encontró el lote.");
      const enOrigen = db.stocks.filter((item) => item.units > 0 && item.locationId === from);
      const enDestino = db.stocks.filter((item) => item.units > 0 && item.locationId === target);
      if (!enDestino.some((item) => item.shared !== true)) fail("Ese casillero no tiene una paleta para intercambiar.");
      for (const item of enOrigen) {
        if (item.id !== stock.id) exigirMovible(db, item);
      }
      for (const item of enDestino) exigirMovible(db, item);
      const ahora = new Date().toISOString();
      const registrar = (item: Stock, origen: string, destino: string) => {
        const lote = db.lots.find((lot) => lot.id === item.lotId);
        item.locationId = destino;
        if (!lote) return;
        const acompana = item.shared === true ? " · acompaña a la paleta" : "";
        pushMovement(db, {
          type: "reubicacion",
          lotId: lote.id,
          locationId: destino,
          units: item.units,
          weight: round3(item.units * kgPerUnit(item, lote)),
          note: `${origen} → ${destino} · intercambio de paletas${acompana} · Observación: ${nota}`,
          createdAt: ahora,
        });
      };
      for (const item of enOrigen) registrar(item, from, target);
      for (const item of enDestino) registrar(item, target, from);
      avisarMovimiento(db, input.actor, from, target, true);
      return { lotId: lot.id, from, locationId: target };
    }
    const nota = (input.observation ?? "").trim().replace(/\s+/g, " ");
    if (nota === "") fail("Indica en la observación por qué se cambia la paleta de casillero.");
    if (nota.length > 240) fail("La observación es demasiado larga.");
    const from = stock.locationId;
    const lot = db.lots.find((item) => item.id === stock.lotId);
    if (!lot) fail("No se encontró el lote.");
    const riders = stock.shared ? [] : db.stocks.filter((item) => item.shared === true && item.units > 0 && item.locationId === from);
    stock.locationId = target;
    const now = new Date().toISOString();
    pushMovement(db, {
      type: "reubicacion",
      lotId: lot.id,
      locationId: target,
      units: stock.units,
      weight: round3(stock.units * kgPerUnit(stock, lot)),
      note: riders.length > 0 ? `${from} → ${target} · el sobrante lo acompaña · Observación: ${nota}` : `${from} → ${target} · Observación: ${nota}`,
      createdAt: now,
    });
    avisarMovimiento(db, input.actor, from, target);
    for (const rider of riders) {
      const riderLot = db.lots.find((item) => item.id === rider.lotId);
      rider.locationId = target;
      if (!riderLot) continue;
      pushMovement(db, {
        type: "reubicacion",
        lotId: rider.lotId,
        locationId: target,
        units: rider.units,
        weight: round3(rider.units * kgPerUnit(rider, riderLot)),
        note: `${from} → ${target} · acompaña a la paleta · Observación: ${nota}`,
        createdAt: now,
      });
    }
    return { lotId: lot.id, from, locationId: target };
  });
}

export type ArregloRecepcion = {
  paquetes: number;
  rollos: number;
  cada: number;
  total: number | null;
  confirmar: boolean;
};

export type EtiquetaRecepcion = {
  productId: string;
  lotId: string;
  expiresAt: string;
  locationId?: string;
  arreglos: ArregloRecepcion[];
};

export function recibirGrupo(input: { modo: "empaque" | "materias"; supplierId: string; receivedAt: string; locationId?: string; etiquetas: EtiquetaRecepcion[] }) {
  return update((db) => {
    const modo = input.modo;
    if (modo !== "empaque" && modo !== "materias") fail("No se indicó el tipo de recepción.");
    if (!isISODate(input.receivedAt)) fail("Revisa la fecha de recepción.");
    const today = todayISO();
    if (input.receivedAt > today) fail("La fecha de recepción no puede ser futura.");
    const supplier = db.suppliers.find((item) => item.id === input.supplierId);
    if (!supplier) fail("Elige un proveedor del catálogo.");
    if (supplier.name.length > 120) fail("El nombre del proveedor es demasiado largo.");
    const etiquetas = input.etiquetas ?? [];
    if (etiquetas.length < 2) fail(modo === "empaque" ? "Agrega al menos dos etiquetas." : "Agrega al menos dos materias primas.");
    if (etiquetas.length > 12) fail("Son demasiadas líneas para una sola recepción.");

    const lugares: string[] = [];
    if (modo === "empaque") {
      lugares.push(casilleroLibre(db, input.locationId ?? ""));
    }

    const ahora = new Date().toISOString();
    const grupoId = modo === "empaque" ? nextId(db, "GRP") : undefined;
    const planillas: { lotId: string; locationId: string; pallet: number | null; loteVisible: string }[] = [];
    let allergen = false;
    let indice = 0;

    for (const etiqueta of etiquetas) {
      const product = db.products.find((item) => item.id === etiqueta.productId);
      if (!product) fail("Elige un producto del catálogo.");
      if (modo === "empaque" && product.packaging !== true) fail(`${product.code} no es material de empaque.`);
      if (modo === "materias" && product.packaging === true) fail(`${product.code} es material de empaque. Usa la recepción de una paleta con varias etiquetas.`);
      const measure = medidaDe(product);
      const sinVence = sinVencimiento(etiqueta.expiresAt);
      if (sinVence && product.packaging !== true) fail("Solo el material de empaque puede registrarse sin fecha de vencimiento.");
      if (!sinVence && !isISODate(etiqueta.expiresAt)) fail(`Revisa el vencimiento de ${product.code}.`);
      if (!sinVence && etiqueta.expiresAt < input.receivedAt) fail(`El vencimiento de ${product.code} es anterior a la recepción.`);
      const arreglos = etiqueta.arreglos ?? [];
      if (arreglos.length === 0) fail(`Agrega el arreglo de ${product.code}.`);
      if (modo === "materias" && arreglos.length !== 1) fail("Cada materia prima lleva un arreglo y su propia paleta.");
      const locationId = modo === "empaque" ? lugares[0] : casilleroLibre(db, etiqueta.locationId ?? "");
      if (modo === "materias") {
        if (lugares.includes(locationId)) fail(`El casillero ${locationId} está repetido.`);
        lugares.push(locationId);
      }
      const lot = asegurarLote(db, etiqueta.lotId, product, {
        receivedAt: input.receivedAt,
        expiresAt: sinVence ? "N/A" : etiqueta.expiresAt,
        proveedor: supplier.name,
        ahora,
        measure,
      });
      if (loteEsAlergeno(lot, product)) allergen = true;

      for (const arreglo of arreglos) {
        indice += 1;
        if (indice > 40) fail("Son demasiados arreglos para una sola recepción.");
        const piezas = piezasDe(arreglo, modo);
        const texto = textoArreglo(modo, arreglo.paquetes, arreglo.rollos, arreglo.cada);
        const calculado = round3(piezas * arreglo.cada);
        const escrito = arreglo.total;
        let units = piezas;
        let weightPerUnit = arreglo.cada;
        if (escrito != null && !sameWeight(calculado, escrito)) {
          if (!arreglo.confirmar) fail(`${texto} da ${formatMedida(calculado, measure)} y el total escrito es ${formatMedida(escrito, measure)}. Corrígelo o confirma el total.`);
          if (!(escrito > 0)) fail("El total confirmado tiene que ser mayor que cero.");
          if (measure === "u" && Number.isInteger(escrito) && escrito % piezas === 0) weightPerUnit = escrito / piezas;
          else if (measure === "u") {
            units = escrito;
            weightPerUnit = 1;
          } else weightPerUnit = round3(escrito / piezas);
        }
        const pallet = siguientePaleta(db, lot.id);
        if (!lot.weightPerUnit) lot.weightPerUnit = round3(weightPerUnit);
        lot.unitsReceived = round3(lot.unitsReceived + units);
        lot.palletCount = contarPaletas(db, lot.id) + 1;
        const weight = round3(units * weightPerUnit);
        db.stocks.push({
          id: nextId(db, "ST"),
          lotId: lot.id,
          locationId,
          units,
          temporary: false,
          pallet,
          weightPerUnit: round3(weightPerUnit),
          grupoId,
          composicion: texto,
        });
        pushMovement(db, {
          type: "entrada",
          lotId: lot.id,
          locationId,
          units,
          weight,
          note: `${modo === "empaque" ? "Empaque en una paleta" : "Recepción de varias materias"} · ${texto}`,
          createdAt: ahora,
        });
        rememberLabel(db, {
          lotId: lot.id,
          locationId,
          createdAt: ahora,
          pallet,
          palletCount: lot.palletCount,
          units,
          weightPerUnit: round3(weightPerUnit),
          composicion: texto,
        });
        planillas.push({ lotId: lot.id, locationId, pallet, loteVisible: lot.impreso ?? lot.id });
      }
    }

    return { lotIds: [...new Set(planillas.map((item) => item.lotId))], planillas, allergen };
  });
}

function formatMedida(value: number, measure: Measure) {
  if (measure === "m") return `${value} m`;
  if (measure === "u") return `${value} unidades`;
  return `${value} kg`;
}

function loteEscrito(raw: string) {
  const id = raw.trim().toUpperCase();
  if (id.length < 2) fail("Indica el lote asignado.");
  if (id.length > 40) fail("El lote asignado es demasiado largo.");
  if (id.includes("|") || id.includes("·")) fail("El lote asignado no puede llevar | ni ·.");
  if (!/^[A-Z0-9][A-Z0-9._\-/]*$/.test(id)) fail("El lote asignado solo puede usar letras, números, guiones, puntos y barras.");
  return id;
}

function unirLotesReales(previos: string[] | undefined, nuevos: string[]) {
  return lotesRealesDe([...(previos ?? []), ...nuevos]);
}

function lotesRealesDe(raw: string[] | null | undefined) {
  const vistos = new Set<string>();
  const reales: string[] = [];
  for (const item of raw ?? []) {
    const value = item.trim().toUpperCase().replace(/\s+/g, " ");
    if (!value) continue;
    if (value.length > 40) fail("El lote real es demasiado largo.");
    if (value.includes("|") || value.includes("·")) fail("El lote real no puede llevar | ni ·.");
    if (vistos.has(value)) continue;
    vistos.add(value);
    reales.push(value);
  }
  if (reales.length > 12) fail("Son demasiados lotes reales.");
  return reales.length ? reales : undefined;
}

function piezasDe(arreglo: ArregloRecepcion, modo: "empaque" | "materias") {
  const suelto = modo === "empaque" && arreglo.paquetes === 0;
  if (!suelto && (!Number.isInteger(arreglo.paquetes) || arreglo.paquetes <= 0 || arreglo.paquetes > 10000)) {
    fail(modo === "materias" ? "Indica los sacos del arreglo." : "Indica los paquetes del arreglo.");
  }
  if (!Number.isInteger(arreglo.rollos) || arreglo.rollos <= 0 || arreglo.rollos > 10000) fail(modo === "materias" ? "Indica los sacos del arreglo." : "Indica los bultos del arreglo.");
  if (!(arreglo.cada > 0) || arreglo.cada > 100000000) fail(modo === "materias" ? "Indica los kilos de cada saco." : "Indica las unidades de cada bulto.");
  return suelto ? arreglo.rollos : arreglo.paquetes * arreglo.rollos;
}

function textoArreglo(modo: "empaque" | "materias", paquetes: number, rollos: number, cada: number) {
  const cuenta = (cantidad: number, uno: string, varios: string) => `${cantidad} ${cantidad === 1 ? uno : varios}`;
  if (modo === "materias") return `${cuenta(paquetes, "saco", "sacos")} × ${cada} kg`;
  if (paquetes <= 0) return rollos === 1 ? `1 bulto × ${cada}` : `${cuenta(rollos, "bulto", "bultos")} × ${cada}`;
  if (paquetes === 1 && rollos === 1) return `1 bulto × ${cada}`;
  return `${cuenta(paquetes, "paquete", "paquetes")} × ${cuenta(rollos, "bulto", "bultos")} × ${cada}`;
}

function casilleroLibre(db: Database, raw: string) {
  const id = raw.trim().toUpperCase();
  if (!parseLocation(id)) fail("Elige un casillero del rack.");
  if (blockedSet(db).has(id)) fail(`La ubicación ${id} está bloqueada.`);
  if (occupiedSet(db).has(id)) fail(`La ubicación ${id} ya tiene un lote.`);
  return id;
}

function asegurarLote(
  db: Database,
  raw: string,
  product: Product,
  datos: { receivedAt: string; expiresAt: string; proveedor: string; ahora: string; measure: Measure; lotesReales?: string[] | null },
) {
  const clave = loteEscrito(raw);
  const reales = lotesRealesDe(datos.lotesReales);
  const mismo = db.lots.find((lot) => lot.productId === product.id && (lot.impreso ?? lot.id).toUpperCase() === clave);
  if (mismo) {
    if (mismo.expiresAt !== datos.expiresAt) fail(`El lote ${clave} de ${product.code} ya tiene otro vencimiento.`);
    if (reales) mismo.lotesReales = unirLotesReales(mismo.lotesReales, reales);
    mismo.liberado = false;
    return mismo;
  }
  let id = clave;
  if (db.lots.some((lot) => lot.id.toUpperCase() === id)) id = `${clave}·${product.code}`;
  if (id.length > 40) fail("El número de lote es demasiado largo para distinguirlo de otro material.");
  if (db.lots.some((lot) => lot.id.toUpperCase() === id.toUpperCase())) fail(`Ya existe el lote ${clave} para ${product.code}.`);
  const allergen = productoEsAlergeno(product);
  const lot = {
    id,
    productId: product.id,
    unitsReceived: 0,
    weightPerUnit: 0,
    palletCount: 0,
    receivedAt: datos.receivedAt,
    expiresAt: datos.expiresAt,
    documentRef: datos.proveedor,
    proveedor: datos.proveedor,
    impreso: id === clave ? undefined : clave,
    lotesReales: reales,
    createdAt: datos.ahora,
    allergen,
    measure: datos.measure,
    liberado: false,
  };
  db.lots.push(lot);
  return lot;
}

type RecepcionConMateriales = {
  supplierId: string;
  receivedAt: string;
  numeroRecepcion?: string | null;
  host: {
    productId: string;
    lotId: string;
    expiresAt: string;
    totalKg: number | null;
    palletCount: number | null;
    unitsPerPallet: number | null;
    weightPerUnit: number | null;
    exceptions: { count: number; units: number; weightPerUnit: number; location?: string | null }[];
    locations: string[];
    riderLocation: string | null;
    arreglos: ArregloRecepcion[];
    lotesReales?: string[] | null;
  };
  materiales: {
    productId: string;
    lotId: string;
    expiresAt: string;
    donde: "propia" | "misma";
    totalKg: number | null;
    palletCount: number | null;
    unitsPerPallet: number | null;
    weightPerUnit: number | null;
    exceptions: { count: number; units: number; weightPerUnit: number; location?: string | null }[];
    locations: string[];
    riderLocation?: string | null;
    arreglos: ArregloRecepcion[];
    lotesReales?: string[] | null;
  }[];
};

type HostEditado = {
  lotId: string;
  codigo: string;
  nombre: string;
  allergen: boolean;
  slots: { locationId: string; temporary: boolean }[];
  planillas: { lotId: string; locationId: string; pallet: number | null; loteVisible: string }[];
};

export function recibirConMateriales(input: RecepcionConMateriales) {
  return update((db) => recibirConMaterialesEnDb(db, input));
}

export function editarRecepcionConMateriales(input: { host: ReceiveInput; materiales: RecepcionConMateriales["materiales"] }) {
  return update((db) => {
    if (!input.host.reemplaza?.trim()) fail("No se indicó la recepción que quieres editar.");
    if (input.materiales.length === 0) fail("Agrega el material nuevo.");
    if (input.materiales.some((item) => item.donde !== "propia")) fail("Al editar, cada material nuevo va en sus propias paletas.");
    const editado = receiveEnDb(db, input.host);
    const product = db.products.find((item) => item.id === input.host.productId)!;
    const lot = db.lots.find((item) => item.id === editado.lotId)!;
    const stocks = db.stocks.filter((stock) => stock.lotId === lot.id && stock.units > 0);
    const host: HostEditado = {
      lotId: lot.id,
      codigo: product.code,
      nombre: product.name,
      allergen: editado.allergen,
      slots: stocks.filter((stock) => stock.shared !== true).map((stock) => ({ locationId: stock.locationId, temporary: stock.temporary })),
      planillas: stocks.map((stock) => ({ lotId: lot.id, locationId: stock.locationId, pallet: stock.shared ? null : (stock.pallet ?? null), loteVisible: lot.impreso ?? lot.id })),
    };
    return recibirConMaterialesEnDb(
      db,
      { supplierId: input.host.supplierId ?? "", receivedAt: input.host.receivedAt, numeroRecepcion: input.host.numeroRecepcion, host: { productId: product.id, lotId: lot.id, expiresAt: lot.expiresAt, totalKg: null, palletCount: null, unitsPerPallet: null, weightPerUnit: null, exceptions: [], locations: [], riderLocation: null, arreglos: [] }, materiales: input.materiales },
      host,
    );
  });
}

function recibirConMaterialesEnDb(db: Database, input: RecepcionConMateriales, hostEditado?: HostEditado) {
  if (!isISODate(input.receivedAt)) fail("Revisa la fecha de recepción.");
  const today = todayISO();
  if (input.receivedAt > today) fail("La fecha de recepción no puede ser futura.");
  const supplier = db.suppliers.find((item) => item.id === input.supplierId);
  if (!supplier) fail("Elige un proveedor del catálogo.");
  if (supplier.name.length > 120) fail("El nombre del proveedor es demasiado largo.");
  const materiales = input.materiales ?? [];
  if (materiales.length > 11) fail("Son demasiadas líneas para una sola recepción.");
  if (materiales.length === 0 && input.host.arreglos.length < 2) fail("Agrega otro material o otro arreglo de esta paleta.");
  const numeroRecepcion = hostEditado ? input.numeroRecepcion?.trim() || null : validarNumeroRecepcion(db, input.numeroRecepcion);
  const algunaMisma = materiales.some((item) => item.donde === "misma");
  const grupoId = algunaMisma || input.host.arreglos.length > 1 ? nextId(db, "GRP") : undefined;
  const occupied = new Set(occupiedSet(db));
  const blocked = blockedSet(db);
  const ahora = new Date().toISOString();
  const planillas: { lotId: string; locationId: string; pallet: number | null; loteVisible: string }[] = [];
  let allergen = false;
  let indice = 0;
  const ficha = new Map<string, { codigo: string; nombre: string }>();
  let hostLocation = "";
  let hostTemporal = false;
  const paletasRecepcion: { locationId: string; temporary: boolean }[] = [];

  if (hostEditado) {
    ficha.set(hostEditado.lotId, { codigo: hostEditado.codigo, nombre: hostEditado.nombre });
    if (hostEditado.allergen) allergen = true;
    paletasRecepcion.push(...hostEditado.slots);
    planillas.push(...hostEditado.planillas);
  } else {
    const hostProduct = db.products.find((item) => item.id === input.host.productId);
    if (!hostProduct) fail("Elige un producto del catálogo.");
    const hostMeasure = medidaDe(hostProduct);
    const hostVence = sinVencimiento(input.host.expiresAt);
    if (hostVence && hostProduct.packaging !== true) fail("Solo el material de empaque puede registrarse sin fecha de vencimiento.");
    if (!hostVence && !isISODate(input.host.expiresAt)) fail("Revisa la fecha de vencimiento.");
    if (!hostVence && input.host.expiresAt < input.receivedAt) fail("El vencimiento es anterior a la recepción.");
    const hostLot = asegurarLote(db, input.host.lotId, hostProduct, {
      receivedAt: input.receivedAt,
      expiresAt: hostVence ? "N/A" : input.host.expiresAt,
      proveedor: supplier.name,
      ahora,
      measure: hostMeasure,
      lotesReales: input.host.lotesReales,
    });
    anotarNumeroRecepcion(hostLot, numeroRecepcion);
    if (loteEsAlergeno(hostLot, hostProduct)) allergen = true;
    ficha.set(hostLot.id, { codigo: hostProduct.code, nombre: hostProduct.name });

    if (input.host.arreglos.length > 0) {
      const slots = assignChosen(occupied, blocked, input.host.locations.slice(0, 1));
      if (slots.length !== 1) fail("Elige el casillero o el pasillo de la paleta.");
      hostLocation = slots[0].locationId;
      hostTemporal = slots[0].temporary;
      paletasRecepcion.push(slots[0]);
      for (const arreglo of input.host.arreglos) {
        indice += 1;
        if (indice > 40) fail("Son demasiados arreglos para una sola recepción.");
        anotarArreglo(db, {
          lot: hostLot,
          product: hostProduct,
          arreglo,
          locationId: hostLocation,
          temporary: hostTemporal,
          grupoId,
          ahora,
          planillas,
        });
      }
    } else {
      const plan = planReception({
        palletCount: input.host.palletCount,
        unitsPerPallet: input.host.unitsPerPallet,
        weightPerUnit: input.host.weightPerUnit,
        packaging: hostProduct.packaging === true,
        measure: hostMeasure,
        exceptions: input.host.exceptions ?? [],
      });
      if (!plan.ok) fail(plan.error);
      if (input.host.totalKg == null) {
        fail(hostMeasure === "m" ? "Indica los metros totales del camión." : hostMeasure === "u" ? "Indica las unidades totales del camión." : "Indica los kilos totales del camión.");
      }
      if (!sameWeight(plan.totalKg, input.host.totalKg)) fail(weightGapMessage(plan.totalKg, input.host.totalKg, hostMeasure));
      const slots = assignChosen(occupied, blocked, input.host.locations);
      if (slots.length !== plan.pallets.length) fail("Elige un casillero para cada paleta.");
      exigirParciales(slots.map((slot) => slot.locationId), inicioArregloParcial(plan));
      paletasRecepcion.push(...slots);
      hostLocation = slots[0].locationId;
      hostTemporal = slots[0].temporary;
      if (!hostLot.weightPerUnit) hostLot.weightPerUnit = input.host.weightPerUnit ?? plan.pallets[0].weightPerUnit;
      hostLot.unitsReceived = round3(hostLot.unitsReceived + plan.totalUnits);
      hostLot.palletCount = contarPaletas(db, hostLot.id) + plan.pallets.length;
      plan.pallets.forEach((pallet, index) => {
        const slot = slots[index];
        const number = siguientePaleta(db, hostLot.id);
        db.stocks.push({
          id: nextId(db, "ST"),
          lotId: hostLot.id,
          locationId: slot.locationId,
          units: pallet.units,
          temporary: slot.temporary,
          pallet: number,
          weightPerUnit: pallet.weightPerUnit,
          grupoId: index === 0 ? grupoId : undefined,
        });
        pushMovement(db, {
          type: "entrada",
          lotId: hostLot.id,
          locationId: slot.locationId,
          units: pallet.units,
          weight: pallet.weight,
          note: `Paleta ${number}/${hostLot.palletCount}`,
          createdAt: ahora,
        });
        rememberLabel(db, {
          lotId: hostLot.id,
          locationId: slot.locationId,
          createdAt: ahora,
          pallet: number,
          palletCount: hostLot.palletCount,
          units: pallet.units,
          weightPerUnit: pallet.weightPerUnit,
        });
        planillas.push({ lotId: hostLot.id, locationId: slot.locationId, pallet: number, loteVisible: hostLot.impreso ?? hostLot.id });
      });
      if (plan.riders.length > 0) {
        if (!hostProduct.packaging) fail("Solo el material de empaque puede registrar un sobrante sin paleta.");
        const lugares = lugaresDeSobrantes(plan.riders, input.host.exceptions ?? [], input.host.riderLocation, slots, occupied, blocked);
        for (const sobrante of lugares) {
          db.stocks.push({
            id: nextId(db, "ST"),
            lotId: hostLot.id,
            locationId: sobrante.locationId,
            units: sobrante.units,
            temporary: sobrante.temporary,
            shared: true,
            weightPerUnit: sobrante.weightPerUnit,
          });
          pushMovement(db, {
            type: "entrada",
            lotId: hostLot.id,
            locationId: sobrante.locationId,
            units: sobrante.units,
            weight: sobrante.weight,
            note: "Sobrante de empaque",
            createdAt: ahora,
          });
          rememberLabel(db, {
            lotId: hostLot.id,
            locationId: sobrante.locationId,
            createdAt: ahora,
            units: sobrante.units,
            weightPerUnit: sobrante.weightPerUnit,
            shared: true,
          });
          planillas.push({ lotId: hostLot.id, locationId: sobrante.locationId, pallet: null, loteVisible: hostLot.impreso ?? hostLot.id });
        }
      }
    }
  }

  for (const material of materiales) {
    const product = db.products.find((item) => item.id === material.productId);
    if (!product) fail("Elige un producto del catálogo.");
    const measure = medidaDe(product);
    const sinVence = sinVencimiento(material.expiresAt);
    if (sinVence && product.packaging !== true) fail("Solo el material de empaque puede registrarse sin fecha de vencimiento.");
    if (!sinVence && !isISODate(material.expiresAt)) fail(`Revisa el vencimiento de ${product.code}.`);
    if (!sinVence && material.expiresAt < input.receivedAt) fail(`El vencimiento de ${product.code} es anterior a la recepción.`);
    const lot = asegurarLote(db, material.lotId, product, {
      receivedAt: input.receivedAt,
      expiresAt: sinVence ? "N/A" : material.expiresAt,
      proveedor: supplier.name,
      ahora,
      measure,
      lotesReales: material.lotesReales,
    });
    anotarNumeroRecepcion(lot, numeroRecepcion);
    if (loteEsAlergeno(lot, product)) allergen = true;
    if (!ficha.has(lot.id)) ficha.set(lot.id, { codigo: product.code, nombre: product.name });
    if (material.donde === "misma") {
      if (!hostLocation) fail("Elige el casillero o el pasillo de la paleta.");
      if (material.arreglos.length === 0) fail(`Agrega el arreglo de ${product.code}.`);
      for (const arreglo of material.arreglos) {
        indice += 1;
        if (indice > 40) fail("Son demasiados arreglos para una sola recepción.");
        anotarArreglo(db, { lot, product, arreglo, locationId: hostLocation, temporary: hostTemporal, grupoId, ahora, planillas });
      }
      continue;
    }
    if (material.donde !== "propia") fail("Indica si el material va en su paleta o en la misma.");
    const plan = planReception({
      palletCount: material.palletCount,
      unitsPerPallet: material.unitsPerPallet,
      weightPerUnit: material.weightPerUnit,
      packaging: product.packaging === true,
      measure,
      exceptions: material.exceptions ?? [],
    });
    if (!plan.ok) fail(plan.error);
    if (material.totalKg == null) {
      fail(measure === "m" ? `Indica los metros totales de ${product.code}.` : measure === "u" ? `Indica las unidades totales de ${product.code}.` : `Indica los kilos totales de ${product.code}.`);
    }
    if (!sameWeight(plan.totalKg, material.totalKg)) fail(weightGapMessage(plan.totalKg, material.totalKg, measure));
    const slots = assignChosen(occupied, blocked, material.locations);
    if (slots.length !== plan.pallets.length) fail(`Elige un casillero para cada paleta de ${product.code}.`);
    exigirParciales(slots.map((slot) => slot.locationId), inicioArregloParcial(plan));
    if (!lot.weightPerUnit) lot.weightPerUnit = material.weightPerUnit ?? plan.pallets[0]?.weightPerUnit ?? plan.riders[0]?.weightPerUnit ?? 0;
    lot.unitsReceived = round3(lot.unitsReceived + plan.totalUnits);
    lot.palletCount = contarPaletas(db, lot.id) + plan.pallets.length;
    for (let index = 0; index < plan.pallets.length; index += 1) {
      const pallet = plan.pallets[index];
      const slot = slots[index];
      const number = siguientePaleta(db, lot.id);
      db.stocks.push({
        id: nextId(db, "ST"),
        lotId: lot.id,
        locationId: slot.locationId,
        units: pallet.units,
        temporary: slot.temporary,
        pallet: number,
        weightPerUnit: pallet.weightPerUnit,
      });
      pushMovement(db, {
        type: "entrada",
        lotId: lot.id,
        locationId: slot.locationId,
        units: pallet.units,
        weight: pallet.weight,
        note: `Paleta ${number}/${lot.palletCount}`,
        createdAt: ahora,
      });
      rememberLabel(db, {
        lotId: lot.id,
        locationId: slot.locationId,
        createdAt: ahora,
        pallet: number,
        palletCount: lot.palletCount,
        units: pallet.units,
        weightPerUnit: pallet.weightPerUnit,
      });
      planillas.push({ lotId: lot.id, locationId: slot.locationId, pallet: number, loteVisible: lot.impreso ?? lot.id });
    }
    paletasRecepcion.push(...slots);
    if (plan.riders.length > 0) {
      if (!product.packaging) fail("Solo el material de empaque puede registrar un sobrante sin paleta.");
      const lugares = lugaresDeSobrantes(plan.riders, material.exceptions ?? [], material.riderLocation, paletasRecepcion, occupied, blocked);
      for (const sobrante of lugares) {
        db.stocks.push({
          id: nextId(db, "ST"),
          lotId: lot.id,
          locationId: sobrante.locationId,
          units: sobrante.units,
          temporary: sobrante.temporary,
          shared: true,
          weightPerUnit: sobrante.weightPerUnit,
        });
        pushMovement(db, {
          type: "entrada",
          lotId: lot.id,
          locationId: sobrante.locationId,
          units: sobrante.units,
          weight: sobrante.weight,
          note: "Sobrante de empaque",
          createdAt: ahora,
        });
        rememberLabel(db, {
          lotId: lot.id,
          locationId: sobrante.locationId,
          createdAt: ahora,
          units: sobrante.units,
          weightPerUnit: sobrante.weightPerUnit,
          shared: true,
        });
        planillas.push({ lotId: lot.id, locationId: sobrante.locationId, pallet: null, loteVisible: lot.impreso ?? lot.id });
      }
    }
  }

  if (indice > 40) fail("Son demasiados arreglos para una sola recepción.");
  const hojas = new Map<string, number>();
  for (const item of planillas) hojas.set(item.lotId, (hojas.get(item.lotId) ?? 0) + 1);
  const lineas = [...ficha.keys()].flatMap((id) => {
    const datos = ficha.get(id);
    const cuenta = hojas.get(id) ?? 0;
    if (!datos || cuenta === 0) return [];
    return [{ lotId: id, lote: planillas.find((item) => item.lotId === id)?.loteVisible ?? id, codigo: datos.codigo, nombre: datos.nombre, hojas: cuenta }];
  });
  return { lotIds: [...new Set(planillas.map((item) => item.lotId))], planillas, lineas, allergen };
}

function contarPaletas(db: Database, lotId: string) {
  return db.stocks.filter((stock) => stock.lotId === lotId && stock.pallet != null && stock.shared !== true).length;
}

function tomarNumeroPaleta(db: Database, ocupados?: ReadonlySet<number>) {
  let numero = db.ultimaPaleta + 1;
  while (ocupados?.has(numero)) numero += 1;
  db.ultimaPaleta = numero;
  return numero;
}

function siguientePaleta(db: Database, lotId: string) {
  const ocupados = new Set<number>();
  let maxEnLote = 0;
  for (const stock of db.stocks) {
    if (stock.lotId !== lotId || stock.pallet == null) continue;
    ocupados.add(stock.pallet);
    if (stock.pallet > maxEnLote) maxEnLote = stock.pallet;
  }
  if (maxEnLote >= db.ultimaPaleta + 1) {
    let numero = maxEnLote + 1;
    while (ocupados.has(numero)) numero += 1;
    return numero;
  }
  return tomarNumeroPaleta(db, ocupados);
}

function anotarArreglo(
  db: Database,
  args: {
    lot: { id: string; impreso?: string; unitsReceived: number; weightPerUnit: number; palletCount?: number };
    product: Product;
    arreglo: ArregloRecepcion;
    locationId: string;
    temporary?: boolean;
    grupoId?: string;
    ahora: string;
    planillas: { lotId: string; locationId: string; pallet: number | null; loteVisible: string }[];
  },
) {
  const measure = medidaDe(args.product);
  const modo = args.product.packaging === true || measure !== "kg" ? "empaque" : "materias";
  const arreglo = modo === "materias" ? { ...args.arreglo, rollos: 1 } : args.arreglo;
  const piezas = piezasDe(arreglo, modo);
  const texto = textoArreglo(modo, arreglo.paquetes, arreglo.rollos, arreglo.cada);
  const calculado = round3(piezas * arreglo.cada);
  const escrito = arreglo.total;
  let units = piezas;
  let weightPerUnit = arreglo.cada;
  if (escrito != null && !sameWeight(calculado, escrito)) {
    if (!arreglo.confirmar) fail(`${texto} da ${formatMedida(calculado, measure)} y el total escrito es ${formatMedida(escrito, measure)}. Corrígelo o confirma el total.`);
    if (!(escrito > 0)) fail("El total confirmado tiene que ser mayor que cero.");
    if (measure === "u" && Number.isInteger(escrito) && escrito % piezas === 0) weightPerUnit = escrito / piezas;
    else if (measure === "u") {
      units = escrito;
      weightPerUnit = 1;
    } else weightPerUnit = round3(escrito / piezas);
  }
  const pallet = siguientePaleta(db, args.lot.id);
  if (!args.lot.weightPerUnit) args.lot.weightPerUnit = round3(weightPerUnit);
  args.lot.unitsReceived = round3(args.lot.unitsReceived + units);
  args.lot.palletCount = contarPaletas(db, args.lot.id) + 1;
  const weight = round3(units * weightPerUnit);
  db.stocks.push({
    id: nextId(db, "ST"),
    lotId: args.lot.id,
    locationId: args.locationId,
    units,
    temporary: args.temporary === true,
    pallet,
    weightPerUnit: round3(weightPerUnit),
    grupoId: args.grupoId,
    composicion: texto,
  });
  pushMovement(db, {
    type: "entrada",
    lotId: args.lot.id,
    locationId: args.locationId,
    units,
    weight,
    note: `Misma paleta · ${texto}`,
    createdAt: args.ahora,
  });
  rememberLabel(db, {
    lotId: args.lot.id,
    locationId: args.locationId,
    createdAt: args.ahora,
    pallet,
    palletCount: args.lot.palletCount,
    units,
    weightPerUnit: round3(weightPerUnit),
    composicion: texto,
  });
  args.planillas.push({ lotId: args.lot.id, locationId: args.locationId, pallet, loteVisible: args.lot.impreso ?? args.lot.id });
}

export function sincronizarRacksDesdeMapeo(paletas: PaletaMapeo[], racks: number[], opciones?: { conservar?: boolean }) {
  const rackSet = new Set(racks);
  const conservar = opciones?.conservar === true;
  const enRack = (id: string) => {
    const rack = parseLocation(id)?.rack;
    return rack != null && rackSet.has(rack);
  };
  return update((db) => {
    const now = new Date().toISOString();
    const removedStocks = conservar ? [] : db.stocks.filter((stock) => enRack(stock.locationId));
    const removedStockIds = new Set(removedStocks.map((stock) => stock.id));
    let unblocked: { locationId: string }[] = [];
    if (!conservar) {
      for (const stock of removedStocks) {
        const lot = db.lots.find((item) => item.id === stock.lotId);
        if (!lot) continue;
        lot.unitsReceived = Math.max(0, round3(lot.unitsReceived - stock.units));
      }
      db.stocks = db.stocks.filter((stock) => !removedStockIds.has(stock.id));
      db.exitRequests = db.exitRequests.filter((item) => !removedStockIds.has(item.stockId));
      db.partialLabels = db.partialLabels.filter((item) => !enRack(item.locationId));
      db.labels = db.labels.filter((label) => !enRack(label.locationId));

      unblocked = db.blocks.filter((block) => enRack(block.locationId));
      if (unblocked.length > 0) {
        db.blocks = db.blocks.filter((block) => !enRack(block.locationId));
        pushMovement(db, {
          type: "desbloqueo",
          lotId: null,
          locationId: unblocked[0].locationId,
          units: unblocked.length,
          weight: 0,
          note: "Liberado al sincronizar mapeo del almacén",
          createdAt: now,
        });
      }

      for (const lot of [...db.lots]) {
        if (!db.stocks.some((stock) => stock.lotId === lot.id)) {
          db.lots = db.lots.filter((item) => item.id !== lot.id);
          db.labels = db.labels.filter((label) => label.lotId !== lot.id);
        }
      }
    }

  const productByCode = new Map(db.products.map((product) => [product.code.toUpperCase(), product]));
  const palletOfLot = new Map<string, number>();
  for (const stock of db.stocks) {
    if (stock.pallet == null) continue;
    palletOfLot.set(stock.lotId, Math.max(palletOfLot.get(stock.lotId) ?? 0, stock.pallet));
  }
  let createdProducts = 0;
  let createdLots = 0;
    const ordered = [...paletas].sort((a, b) => a.locationId.localeCompare(b.locationId, "es"));
    const ubicaciones = new Set<string>();
    if (conservar) {
      const destinos = new Set(ordered.map((paleta) => paleta.locationId));
      unblocked = db.blocks.filter((block) => destinos.has(block.locationId));
      if (unblocked.length > 0) {
        db.blocks = db.blocks.filter((block) => !destinos.has(block.locationId));
        pushMovement(db, {
          type: "desbloqueo",
          lotId: null,
          locationId: unblocked[0].locationId,
          units: unblocked.length,
          weight: 0,
          note: "Liberado al completar el mapeo del almacén",
          createdAt: now,
        });
      }
    }

  for (const paleta of ordered) {
    if (ubicaciones.has(paleta.locationId)) fail(`La ubicación ${paleta.locationId} aparece más de una vez en el mapeo.`);
    ubicaciones.add(paleta.locationId);
    if (!enRack(paleta.locationId)) fail(`La ubicación ${paleta.locationId} no pertenece a los racks indicados.`);
    if (db.stocks.some((stock) => stock.locationId === paleta.locationId)) fail(`La ubicación ${paleta.locationId} sigue ocupada.`);

    let product = productByCode.get(paleta.productCode);
    if (!product) {
      product = {
        id: nextId(db, "PRD"),
        code: paleta.productCode,
        name: paleta.productName || paleta.productCode,
        unit: "paleta",
        measure: "kg",
        allergen: productoEsAlergeno({ name: paleta.productName }),
      };
      db.products.push(product);
      productByCode.set(paleta.productCode, product);
      createdProducts += 1;
    }

    let lot = db.lots.find((item) => item.id.toUpperCase() === paleta.lotId.toUpperCase());
    if (!lot) {
      const allergen = productoEsAlergeno(product);
      lot = {
        id: paleta.lotId,
        productId: product.id,
        unitsReceived: 0,
        weightPerUnit: round3(paleta.weightKg),
        receivedAt: paleta.receivedAt,
        expiresAt: paleta.expiresAt,
        documentRef: "Mapeo físico del almacén",
        createdAt: now,
        allergen,
        measure: medidaDe(product),
      };
      db.lots.push(lot);
      createdLots += 1;
    } else if (lot.productId !== product.id) {
      fail(`El lote ${paleta.lotId} ya existe con otro producto.`);
    }

    const pallet = (palletOfLot.get(lot.id) ?? 0) + 1;
    palletOfLot.set(lot.id, pallet);
    lot.unitsReceived += 1;
    lot.palletCount = Math.max(lot.palletCount ?? 0, pallet);

    db.stocks.push({
      id: nextId(db, "ST"),
      lotId: lot.id,
      locationId: paleta.locationId,
      units: 1,
      temporary: false,
      pallet,
      weightPerUnit: round3(paleta.weightKg),
    });
    pushMovement(db, {
      type: "entrada",
      lotId: lot.id,
      locationId: paleta.locationId,
      units: 1,
      weight: round3(paleta.weightKg),
      note: `Mapeo rack · Paleta ${pallet}`,
      createdAt: now,
    });
    rememberLabel(db, {
      lotId: lot.id,
      locationId: paleta.locationId,
      createdAt: now,
      pallet,
      palletCount: lot.palletCount,
      units: 1,
      weightPerUnit: round3(paleta.weightKg),
    });
  }

  ensureLabels(db);
  return {
    racks: [...rackSet].sort((a, b) => a - b),
    paletas: ordered.length,
    createdProducts,
    createdLots,
    unblocked: unblocked.length,
    removedStocks: removedStockIds.size,
  };
  });
}

export function blockSlots(ids: string[], reason: string) {
  return update((db) => {
    if (!Array.isArray(ids) || ids.length === 0) fail("Selecciona al menos una ubicación.");
    const clean = [...new Set(ids)];
    const why = reason.trim();
    if (why.length < 3) fail("Indica el motivo del bloqueo.");
    if (why.length > 140) fail("El motivo es demasiado largo.");
    const occupied = occupiedSet(db);
    for (const id of clean) {
      if (!parseLocation(id)) fail("Hay una ubicación que no existe en el mapa.");
      if (occupied.has(id)) fail(`La ubicación ${id} tiene un lote. Retíralo antes de bloquearla.`);
      if (db.blocks.some((block) => block.locationId === id)) fail(`La ubicación ${id} ya está bloqueada.`);
    }
    const createdAt = new Date().toISOString();
    for (const id of clean) db.blocks.push({ locationId: id, reason: why, createdAt });
    pushMovement(db, {
      type: "bloqueo",
      lotId: null,
      locationId: clean[0],
      units: clean.length,
      weight: 0,
      note: why,
      createdAt,
    });
    return { count: clean.length };
  });
}

export function unblockSlots(ids: string[]) {
  return update((db) => {
    if (!Array.isArray(ids) || ids.length === 0) fail("Selecciona al menos una ubicación bloqueada.");
    const selected = new Set(ids);
    const before = db.blocks.length;
    db.blocks = db.blocks.filter((block) => !selected.has(block.locationId));
    const count = before - db.blocks.length;
    if (count === 0) fail("Esas ubicaciones no están bloqueadas.");
    pushMovement(db, {
      type: "desbloqueo",
      lotId: null,
      locationId: ids[0],
      units: count,
      weight: 0,
      note: "Ubicaciones habilitadas",
      createdAt: new Date().toISOString(),
    });
    return { count };
  });
}

function seed(): Database {
  const db = emptyDb();
  const today = todayISO();
  const addProduct = (code: string, name: string, unit: string) => {
    const product: Product = { id: nextId(db, "PRD"), code, name, unit };
    db.products.push(product);
    return product;
  };
  const sal = addProduct("MP-0108", "Sal refinada", "saco");
  const tripa = addProduct("MP-0215", "Tripa natural", "paquete");
  const aceite = addProduct("MP-0088", "Aceite vegetal", "bidón");
  const condimento = addProduct("MP-0150", "Condimento para embutido", "caja");

  const addLot = (opts: {
    product: Product;
    units: number;
    weight: number;
    receivedDaysAgo: number;
    expiresIn: number;
    locationId: string;
    documentRef: string;
  }) => {
    const receivedAt = daysAgoDate(today, opts.receivedDaysAgo);
    const expiresAt = daysAgoDate(today, -opts.expiresIn);
    const createdAt = daysAgoISO(opts.receivedDaysAgo);
    const lotId = nextLotId(db, receivedAt);
    db.lots.push({
      id: lotId,
      productId: opts.product.id,
      unitsReceived: opts.units,
      weightPerUnit: opts.weight,
      receivedAt,
      expiresAt,
      documentRef: opts.documentRef,
      createdAt,
    });
    db.stocks.push({
      id: nextId(db, "ST"),
      lotId,
      locationId: opts.locationId,
      units: opts.units,
      temporary: opts.locationId === PASILLO,
    });
    pushMovement(db, {
      type: "entrada",
      lotId,
      locationId: opts.locationId,
      units: opts.units,
      weight: round3(opts.units * opts.weight),
      note: `Documento ${opts.documentRef}`,
      createdAt,
    });
  };

  addLot({ product: sal, units: 40, weight: 25, receivedDaysAgo: 12, expiresIn: 200, locationId: "01A05", documentRef: "OC-552" });
  addLot({ product: tripa, units: 15, weight: 1, receivedDaysAgo: 40, expiresIn: -4, locationId: "05D04", documentRef: "GR-1988" });
  addLot({ product: aceite, units: 8, weight: 20, receivedDaysAgo: 15, expiresIn: 90, locationId: "14C08", documentRef: "FAC-10610" });
  addLot({ product: condimento, units: 6, weight: 10, receivedDaysAgo: 8, expiresIn: 12, locationId: PASILLO, documentRef: "OC-610" });

  const blockRange = (rack: number, level: Level, from: number, to: number, reason: string) => {
    const createdAt = daysAgoISO(2);
    for (let depth = from; depth <= to; depth += 1) {
      db.blocks.push({ locationId: locationId(rack, level, depth), reason, createdAt });
    }
    pushMovement(db, {
      type: "bloqueo",
      lotId: null,
      locationId: locationId(rack, level, from),
      units: to - from + 1,
      weight: 0,
      note: reason,
      createdAt,
    });
  };
  blockRange(9, "C", 1, 18, "Seguridad: rack en inspección");
  blockRange(12, "A", 40, 42, "Seguridad: piso húmedo");
  blockRange(16, "D", 37, 42, "Seguridad: zona de mantenimiento");
  ensureLabels(db);
  return db;
}

function daysAgoDate(today: string, daysAgo: number) {
  const [year, month, day] = today.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() - daysAgo);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
