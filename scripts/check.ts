import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { addDays, todayISO } from "../lib/dates";
import { lotQrPayload, parseLotQr, partialQrPayload } from "../lib/qr";
import { MAX_CAPACITY, allLocationIds, fillFromOrigin, fillRack, fillReception, rankFefo, resolveAssignment, round3, ubicacionParcialInvalida } from "../lib/warehouse";
import { menuDe, nombreRango, puedeAprobarSalida, puedeEntrar, puedeRecepcion, puedeReubicar, puedeSalida } from "../lib/acceso";
import { medidaDe, placementNotice } from "../lib/format";
import { coincideHistorial, leerFiltroHistorial } from "../lib/historial-filtro";
import { productosPorMedida } from "../lib/inventario-vista";
import type { LotRow } from "../lib/types";
import { planReception } from "../lib/pallets";

const today = todayISO();
const ranked = rankFefo(
  [
    { stockId: "a", lotId: "L2", locationId: "08A12", units: 1, weightPerUnit: 1, expiresAt: addDays(today, 40), receivedAt: addDays(today, -10), temporary: false },
    { stockId: "b", lotId: "L1", locationId: "03B01", units: 1, weightPerUnit: 1, expiresAt: addDays(today, 5), receivedAt: addDays(today, -2), temporary: false },
    { stockId: "c", lotId: "L0", locationId: "05D04", units: 1, weightPerUnit: 1, expiresAt: addDays(today, -1), receivedAt: addDays(today, -20), temporary: false },
  ],
  today,
);
assert.equal(ranked[0].lotId, "L0");
assert.equal(ranked[0].priority, null);
assert.equal(ranked[1].lotId, "L1");
assert.equal(ranked[1].priority, 1);
assert.equal(ranked[2].priority, 2);
assert.throws(() => resolveAssignment({ requestedId: "PASILLO", suggestedId: "01A01" }), /pasillo/i);
assert.deepEqual(resolveAssignment({ requestedId: null, suggestedId: null }), { locationId: "PASILLO", temporary: true });
assert.equal(MAX_CAPACITY, 2688);
assert.deepEqual(fillFromOrigin(2, ["01A01"]), ["01A02", "01A03"]);
assert.equal(fillFromOrigin(1, allLocationIds()).length, 0);
assert.deepEqual(fillReception(2, ["01A01", "01A02", "01B01"], 1), ["01A03", "01A04"]);
const abRack1 = Array.from({ length: 42 }, (_, index) => {
  const depth = String(index + 1).padStart(2, "0");
  return [`01A${depth}`, `01B${depth}`];
}).flat();
assert.deepEqual(fillReception(2, abRack1, 1), ["01C01", "02A01"]);
assert.equal(ubicacionParcialInvalida(["01C01", "PASILLO-1"], 1), null);
assert.equal(ubicacionParcialInvalida(["01A01", "01D02"], 1), "01D02");
assert.equal(fillFromOrigin(169, [])[168], "02A01");
assert.deepEqual(fillRack(1, 3, ["01A01"]), ["01A02", "01A03", "01A04"]);
assert.deepEqual(fillRack(2, 1, []), ["02A01"]);
assert.deepEqual(fillRack(1, 2, abRack1, 1), ["01C01"]);
assert.equal(fillRack(1, 5, abRack1).some((id) => id.startsWith("02")), false);
assert.match(placementNotice(["01A01", "01A02", "02A01"]), /rack 01 se llenó/i);
assert.match(placementNotice(["01A01"]), /01A01|piso A/i);
const riderPlan = planReception({
  packaging: true,
  palletCount: 2,
  unitsPerPallet: 10,
  weightPerUnit: 1,
  exceptions: [{ count: 0, units: 4, weightPerUnit: 0.5 }],
});
assert.equal(riderPlan.ok && riderPlan.pallets.length, 2);
assert.equal(riderPlan.ok && riderPlan.rider?.units, 4);
assert.equal(riderPlan.ok && riderPlan.riders.length, 1);
const variosSobrantes = planReception({
  packaging: true,
  palletCount: 1,
  unitsPerPallet: 10,
  weightPerUnit: 1,
  exceptions: [
    { count: 0, units: 2, weightPerUnit: 1 },
    { count: 0, units: 3, weightPerUnit: 1 },
  ],
});
assert.equal(variosSobrantes.ok && variosSobrantes.riders.length, 2);
assert.equal(variosSobrantes.ok && variosSobrantes.totalUnits, 15);
assert.equal(riderPlan.ok && riderPlan.totalKg, 22);
const rawRider = planReception({
  palletCount: 1,
  unitsPerPallet: 1,
  weightPerUnit: 1,
  exceptions: [{ count: 0, units: 1, weightPerUnit: 1 }],
});
assert.equal(rawRider.ok, false);
assert.equal(lotQrPayload("lt-1", "01a01", 3), "LT-1|01A01|000003");
assert.deepEqual(parseLotQr("LT-1|01A01|000003"), { lotId: "LT-1", locationId: "01A01", pallet: 3 });
assert.deepEqual(parseLotQr("LT-1|01A01|03"), { lotId: "LT-1", locationId: "01A01", pallet: 3 });
assert.equal(parseLotQr("LT-1|01A01").pallet, null);
assert.throws(() => parseLotQr("PARCIAL|SP-1|LT-1|01A01|01|2|25.000|50.000"), /parcial/i);
assert.equal(puedeEntrar("calidad", "/usuarios"), false);
assert.equal(puedeEntrar("calidad", "/bandeja"), true);
assert.equal(puedeEntrar("calidad", "/recepcion"), true);
assert.equal(puedeEntrar("calidad", "/salidas"), true);
assert.equal(puedeEntrar("consulta", "/bandeja"), true);
assert.equal(puedeEntrar("consulta", "/salidas"), false);
assert.equal(puedeEntrar("pesador", "/bandeja"), true);
assert.equal(puedeEntrar("pesador", "/salidas"), true);
assert.equal(puedeEntrar("pesador", "/recepcion"), true);
assert.equal(puedeEntrar("pesador", "/usuarios"), true);
assert.equal(puedeEntrar("administrador", "/retenidos"), true);
assert.equal(puedeEntrar("pesador", "/retenidos"), false);
assert.equal(puedeEntrar("calidad", "/retenidos"), false);
assert.equal(puedeEntrar("consulta", "/retenidos"), false);
assert.equal(puedeEntrar("consulta", "/recepcion"), false);
assert.equal(puedeEntrar("consulta", "/usuarios"), false);
assert.equal(nombreRango("pesador"), "Almacenista");
assert.equal(puedeSalida("pesador"), true);
assert.equal(puedeAprobarSalida("pesador"), false);
assert.equal(puedeReubicar("pesador"), true);
assert.equal(puedeRecepcion("pesador"), false);
const enlacesAlmacen = menuDe("pesador").flatMap((grupo) => grupo.links.map((enlace) => enlace.href));
assert.ok(enlacesAlmacen.includes("/salidas"));
assert.ok(enlacesAlmacen.includes("/recepcion"));
assert.ok(enlacesAlmacen.includes("/usuarios"));
const enlacesCalidad = menuDe("calidad").flatMap((grupo) => grupo.links.map((enlace) => enlace.href));
assert.ok(enlacesCalidad.includes("/bandeja"));
assert.ok(enlacesCalidad.includes("/mapa"));
assert.equal(enlacesCalidad.includes("/usuarios"), false);
const fila = (extra: Partial<LotRow>): LotRow => ({
  id: "L1",
  productId: "p1",
  productCode: "MP-1",
  productName: "Harina",
  unit: "saco",
  unitsReceived: 10,
  unitsAvailable: 10,
  weightPerUnit: 25,
  weightAvailable: 250,
  receivedAt: today,
  expiresAt: addDays(today, 30),
  status: "vigente",
  allergen: false,
  measure: "kg",
  locations: [],
  ...extra,
});
const materias = productosPorMedida(
  [
    fila({ id: "L1", weightAvailable: 100, unitsAvailable: 4, unitsReceived: 10, weightPerUnit: 25 }),
    fila({ id: "L2", weightAvailable: 50, unitsAvailable: 2, unitsReceived: 4, weightPerUnit: 25, status: "vencido", expiresAt: addDays(today, -1) }),
    fila({ id: "L3", productId: "p2", productCode: "MP-2", productName: "Sal", weightAvailable: 20, unitsReceived: 1, weightPerUnit: 20 }),
    fila({ id: "L4", productId: "p3", productCode: "ME-1", productName: "Cinta", unit: "rollo", measure: "m", weightAvailable: 30, unitsReceived: 2, weightPerUnit: 20 }),
  ],
  "kg",
);
assert.equal(materias.length, 2);
assert.equal(materias[0]?.productCode, "MP-1");
assert.equal(materias[0]?.disponible, 150);
assert.equal(materias[0]?.recibido, 350);
assert.equal(materias[0]?.lotes, 2);
assert.equal(materias[0]?.status, "vencido");
assert.equal(materias[0]?.expiresAt, addDays(today, -1));
assert.equal(materias[1]?.productCode, "MP-2");
assert.equal(productosPorMedida([fila({ measure: "m", weightAvailable: 8 })], "m")[0]?.disponible, 8);
const filtroHistoria = leerFiltroHistorial({ desde: "2026-12-01", hasta: "2026-12-10", lote: " lt-9 ", producto: "Harína" });
const filaHistoria = { createdAt: "2026-12-05T15:00:00.000Z", lotId: "LT-9", productCode: "MP-1", productName: "Harina" };
assert.equal(coincideHistorial(filaHistoria, filtroHistoria), true);
assert.equal(coincideHistorial({ ...filaHistoria, createdAt: "2026-12-20T15:00:00.000Z" }, filtroHistoria), false);
assert.equal(coincideHistorial(filaHistoria, leerFiltroHistorial({ lote: "otro" })), false);
assert.equal(coincideHistorial(filaHistoria, leerFiltroHistorial({ producto: "mp-1" })), true);
assert.equal(coincideHistorial(filaHistoria, leerFiltroHistorial({ desde: "2026-12-20", hasta: "2026-12-01" })), true);

async function main() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "almacen-"));
  process.env.ALMACEN_DATA_PATH = path.join(dir, "vacio.json");
  process.env.ALMACEN_EMPTY = "1";
  const store = await import("../lib/store");
  const product = await store.createProduct({ code: "MP-1", name: "Prueba", unit: "saco" });
  let testLot = 0;
  const reception = (
    units: number,
    weightPerUnit: number,
    extra: {
      mode?: "auto" | "manual" | "pasillo" | "slots";
      locations?: string[] | null;
      documentRef?: string;
      receivedAt?: string;
      expiresAt?: string;
      rack?: number | null;
      level?: "A" | "B" | "C" | "D" | null;
      depth?: number | null;
      totalKg?: number;
      palletCount?: number;
      unitsPerPallet?: number;
      exceptions?: { count: number; units: number; weightPerUnit: number }[];
      lotId?: string;
      liberado?: boolean;
    } = {},
  ) => ({
    lotId: extra.lotId ?? `LT-TST-${String(++testLot).padStart(4, "0")}`,
    productId: product.id,
    totalKg: extra.totalKg ?? round3(units * weightPerUnit),
    palletCount: extra.palletCount ?? 1,
    unitsPerPallet: extra.unitsPerPallet ?? units,
    weightPerUnit,
    exceptions: extra.exceptions ?? [],
    receivedAt: extra.receivedAt ?? today,
    expiresAt: extra.expiresAt ?? addDays(today, 30),
    documentRef: extra.documentRef ?? "T-1",
    mode: extra.mode ?? "auto",
    rack: extra.rack ?? null,
    level: extra.level ?? null,
    depth: extra.depth ?? null,
    locations: extra.locations ?? null,
    liberado: extra.liberado ?? true,
  });

  await assert.rejects(
    () => store.receive(reception(2, 10, { mode: "pasillo", lotId: "LT-TST-RECH-PAS" })),
    (error: unknown) => error instanceof store.StoreError && /libres/i.test(error.message),
  );

  const first = await store.receive(reception(2, 10));
  assert.equal(first.lotId, "LT-TST-0001");
  await assert.rejects(
    () => store.receive({ ...reception(1, 1), lotId: first.lotId }),
    (error: unknown) => error instanceof store.StoreError && /lote/i.test(error.message),
  );
  assert.equal(first.locationId, "01A01");
  const firstLabel = (await store.getLabels()).find((label) => label.lotId === first.lotId && label.locationId === "01A01");
  assert.equal(firstLabel?.units, 2);
  assert.equal(firstLabel?.pallet, 1);
  assert.equal((await store.getHistory("entrada")).some((row) => row.lotId === first.lotId), true);
  const corregida = await store.receive({
    ...reception(4, 12, { lotId: first.lotId, mode: "slots", locations: ["01A02"], totalKg: 48 }),
    reemplaza: first.lotId,
  });
  assert.equal(corregida.locationId, "01A02");
  const corregido = await store.getLotDetail(first.lotId);
  assert.equal(corregido?.stocks[0]?.locationId, "01A02");
  assert.equal(corregido?.stocks[0]?.units, 4);
  assert.equal(corregido?.lot.weightPerUnit, 12);
  assert.equal((await store.getLabels()).some((label) => label.lotId === first.lotId && label.locationId === "01A01"), false);
  const planillaCorregida = await store.datosParaPlanilla(first.lotId);
  assert.equal(planillaCorregida?.stocks[0]?.locationId, "01A02");
  assert.equal(planillaCorregida?.stocks[0]?.units, 4);
  assert.equal(planillaCorregida?.labels[0]?.weightPerUnit, 12);
  await store.receive({
    ...reception(2, 10, { lotId: first.lotId, mode: "slots", locations: ["01A01"], totalKg: 20 }),
    reemplaza: first.lotId,
  });
  assert.equal((await store.getLotDetail(first.lotId))?.stocks[0]?.locationId, "01A01");
  await assert.rejects(
    () => store.receive(reception(2, 10, { totalKg: 999, lotId: "LT-TST-RECH-KG" })),
    (error: unknown) => error instanceof store.StoreError && /arreglo/i.test(error.message),
  );
  await assert.rejects(
    () => store.receive(reception(1, 1, { expiresAt: "N/A", lotId: "LT-TST-RECH-NA" })),
    (error: unknown) => error instanceof store.StoreError && /empaque/i.test(error.message),
  );

  await store.blockSlots(
    allLocationIds().filter((id) => id !== "01A01"),
    "Prueba de capacidad",
  );
  const parked = await store.receive(reception(3, 10, { documentRef: "T-2" }));
  assert.equal(parked.locationId, "PASILLO");
  assert.equal(parked.temporary, true);
  assert.equal((await store.getLotDetail(parked.lotId))?.stocks[0]?.pallet, 2);

  await store.unblockSlots(["08A01"]);
  const parkedStock = (await store.getLotDetail(parked.lotId))?.stocks[0]?.stockId ?? "";
  const moved = await store.relocate({ stockId: parkedStock, mode: "auto", rack: null, level: null, depth: null });
  assert.equal(moved.locationId, "08A01");
  assert.equal((await store.getLotDetail(parked.lotId))?.stocks[0]?.temporary, false);

  await store.unblockSlots(["08A02"]);
  const expired = await store.receive(
    reception(4, 5, {
      receivedAt: addDays(today, -10),
      expiresAt: addDays(today, -1),
      documentRef: "",
      mode: "manual",
      rack: 8,
      level: "A",
      depth: 2,
    }),
  );
  const expiredStock = (await store.getLotDetail(expired.lotId))?.stocks[0]?.stockId ?? "";
  await assert.rejects(
    () => store.dispatchStock({ stockId: expiredStock, units: 1, qr: expired.lotId }),
    (error: unknown) => error instanceof store.StoreError && /vencido/i.test(error.message),
  );
  await assert.rejects(
    () => store.dispatchByQr({ qr: `${expired.lotId}|08A02`, units: 5, destination: "descarte" }),
    (error: unknown) => error instanceof store.StoreError && /supera/i.test(error.message),
  );
  const discardedExit = await store.dispatchByQr({ qr: `${expired.lotId}|08A02`, units: 2, destination: "descarte" });
  assert.equal(discardedExit.partialLabelId, null);
  const discarded = await store.getLotDetail(expired.lotId);
  assert.equal(discarded?.unitsAvailable, 2);
  assert.equal(discarded?.weightAvailable, 10);
  assert.equal(discarded?.stocks[0]?.locationId, "08A02");
  const discardRow = (await store.getHistory("salida")).find((row) => row.lotId === expired.lotId);
  assert.equal(discardRow?.destination, "descarte");
  assert.equal(discardRow?.units, 2);
  assert.equal(discardRow?.weight, 10);
  const kept = (await store.getMap(8)).levels.flatMap((level) => level.cells).find((cell) => cell.id === "08A02");
  assert.equal(kept?.state, "ocupado");
  assert.equal(kept?.units, 2);

  const liveStock = (await store.getLotDetail(parked.lotId))?.stocks[0]?.stockId ?? "";
  await assert.rejects(
    () => store.dispatchStock({ stockId: liveStock, units: 1, qr: "OTRO" }),
    (error: unknown) => error instanceof store.StoreError && /código/i.test(error.message),
  );
  const partialExit = await store.dispatchStock({ stockId: liveStock, units: 1, qr: parked.lotId, destination: "produccion" });
  assert.ok(partialExit.partialLabelId);
  const partialLabel = await store.getPartialLabel(partialExit.partialLabelId);
  assert.equal(partialLabel?.units, 1);
  assert.equal(partialLabel?.weight, 10);
  assert.equal(partialLabel?.locationId, "08A01");
  assert.equal(partialLabel?.destination, "produccion");
  assert.match(partialQrPayload(partialLabel!), /^PARCIAL\|/);
  assert.equal((await store.getLotDetail(parked.lotId))?.unitsAvailable, 2);
  await assert.rejects(
    () => store.dispatchStock({ stockId: liveStock, units: 1, qr: `${parked.lotId}|01A01` }),
    (error: unknown) => error instanceof store.StoreError && /ubicación/i.test(error.message),
  );
  const fullExit = await store.dispatchByQr({ qr: `${parked.lotId}|08A01`, units: 2 });
  assert.equal(fullExit.partialLabelId, null);
  assert.equal((await store.getLotDetail(parked.lotId))?.unitsAvailable, 0);
  assert.equal((await store.getHistory("salida")).some((row) => row.lotId === parked.lotId && row.locationId === "08A01" && row.destination === "produccion"), true);
  const freed = (await store.getMap(8)).levels.flatMap((level) => level.cells).find((cell) => cell.id === "08A01");
  assert.equal(freed?.state, "libre");
  const movedHistory = (await store.getSlotHistory("08A01"));
  assert.equal(movedHistory?.stays.length, 1);
  assert.equal(movedHistory?.stays[0]?.arrival, "reubicacion");
  assert.equal(movedHistory?.stays[0]?.fromLocation, "PASILLO");
  assert.equal(movedHistory?.stays[0]?.status, "salida");
  assert.equal(movedHistory?.stays[0]?.steps.length, 2);
  assert.equal((await store.getSlotHistory("99Z99")), null);

  await store.unblockSlots(["08A03", "08A04"]);
  const batch = await store.receive(
    reception(20, 25, {
      totalKg: 1750,
      palletCount: 2,
      unitsPerPallet: 20,
      exceptions: [{ count: 1, units: 30, weightPerUnit: 25 }],
      documentRef: "T-PAL",
    }),
  );
  const batchLabels = (await store.getLabels())
    .filter((label) => label.lotId === batch.lotId)
    .sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0));
  assert.equal(batchLabels.length, 3);
  assert.deepEqual(
    batchLabels.map((label) => label.units),
    [20, 20, 30],
  );
  assert.deepEqual(
    batchLabels.map((label) => label.locationId),
    ["08A01", "08A03", "08A04"],
  );
  assert.deepEqual(
    batchLabels.map((label) => label.pallet),
    [4, 5, 6],
  );
  assert.equal((await store.getLotDetail(batch.lotId))?.weightAvailable, 1750);
  await assert.rejects(
    () => store.dispatchByQr({ qr: batch.lotId, units: 1 }),
    (error: unknown) => error instanceof store.StoreError && /paletas/i.test(error.message),
  );
  await store.dispatchByQr({ qr: `${batch.lotId}|08A04|06`, units: 30 });
  assert.equal((await store.getLotDetail(batch.lotId))?.stocks.some((stock) => stock.locationId === "08A04"), false);
  assert.equal((await store.getHistory("salida")).find((row) => row.lotId === batch.lotId && row.locationId === "08A04")?.weight, 750);
  const slotHistory = (await store.getSlotHistory("08A04"));
  assert.equal(slotHistory?.stays[0]?.status, "salida");
  assert.equal(slotHistory?.stays[0]?.palletLabel, "000006");
  assert.equal(slotHistory?.stays[0]?.productName, "Prueba");
  assert.equal((await store.getLotDetail(batch.lotId))?.weightAvailable, 1000);

  await store.unblockSlots(["08A06", "08A07", "08A08", "08A09"]);
  const placed = await store.receive(
    reception(1, 10, {
      palletCount: 2,
      unitsPerPallet: 1,
      totalKg: 20,
      mode: "slots",
      locations: ["08A07", "08A06"],
    }),
  );
  assert.deepEqual(
    (await store.getLotDetail(placed.lotId))?.stocks.map((stock) => stock.locationId),
    ["08A07", "08A06"],
  );
  assert.deepEqual(
    (await store.getLotDetail(placed.lotId))?.stocks.map((stock) => stock.pallet),
    [7, 8],
  );
  await assert.rejects(
    () =>
      store.receive(
        reception(1, 10, {
          palletCount: 2,
          unitsPerPallet: 1,
          totalKg: 20,
          mode: "slots",
          locations: ["08A08", "PASILLO"],
          lotId: "LT-TST-RECH-SLOT",
        }),
      ),
    (error: unknown) => error instanceof store.StoreError && /libres/i.test(error.message),
  );

  const origin = (await store.getLotDetail(placed.lotId))?.stocks.find((stock) => stock.locationId === "08A07");
  assert.ok(origin);
  await assert.rejects(
    () => store.movePallet({ stockId: origin.stockId, locationId: "08A07" }),
    (error: unknown) => error instanceof store.StoreError && /distinto/i.test(error.message),
  );
  await assert.rejects(
    () => store.movePallet({ stockId: origin.stockId, locationId: "PASILLO" }),
    (error: unknown) => error instanceof store.StoreError && /pasillo/i.test(error.message),
  );
  await assert.rejects(
    () => store.movePallet({ stockId: origin.stockId, locationId: "08A06" }),
    (error: unknown) => error instanceof store.StoreError && /lote/i.test(error.message),
  );
  await assert.rejects(
    () => store.movePallet({ stockId: origin.stockId, locationId: "08A09" }),
    (error: unknown) => error instanceof store.StoreError && /observaci/i.test(error.message),
  );
  const shifted = await store.movePallet({ stockId: origin.stockId, locationId: "08A09", observation: "Se acomoda el rack." });
  assert.equal(shifted.locationId, "08A09");
  assert.equal(shifted.from, "08A07");
  const afterMove = (await store.getLotDetail(placed.lotId));
  assert.equal(afterMove?.stocks.some((stock) => stock.locationId === "08A09"), true);
  assert.equal(afterMove?.stocks.some((stock) => stock.locationId === "08A07"), false);
  assert.equal((await store.getLabels()).some((label) => label.lotId === placed.lotId && label.locationId === "08A07"), true);
  assert.equal((await store.getSlotHistory("08A07"))?.stays[0]?.status, "reubicada");
  assert.equal((await store.getSlotHistory("08A07"))?.stays[0]?.leftTo, "08A09");
  assert.equal((await store.getSlotHistory("08A09"))?.stays[0]?.arrival, "reubicacion");
  assert.equal((await store.getSlotHistory("08A09"))?.stays[0]?.fromLocation, "08A07");
  assert.equal((await store.getSlotHistory("08A09"))?.stays[0]?.status, "presente");
  assert.equal((await store.getAvisosMovimiento()).length, 0);
  await store.movePallet({
    stockId: origin.stockId,
    locationId: "08A07",
    observation: "El almacenista acomoda la paleta.",
    actor: { nombre: "Luis", rango: "pesador" },
  });
  const avisoMovimiento = (await store.getAvisosMovimiento())[0];
  assert.equal(avisoMovimiento?.usuario, "Luis");
  assert.equal(avisoMovimiento?.desde, "08A09");
  assert.equal(avisoMovimiento?.hasta, "08A07");
  await store.movePallet({
    stockId: origin.stockId,
    locationId: "08A09",
    observation: "El administrador la regresa.",
    actor: { nombre: "Ana", rango: "administrador" },
  });
  assert.equal((await store.getAvisosMovimiento()).length, 1);
  const paletaAjena = afterMove?.stocks.find((stock) => stock.locationId === "08A06");
  assert.ok(paletaAjena);
  const cruzadas = await store.movePallet({
    stockId: origin.stockId,
    locationId: "08A06",
    observation: "Se cruzan las dos paletas.",
    intercambio: true,
    actor: { nombre: "Luis", rango: "pesador" },
  });
  assert.equal(cruzadas.locationId, "08A06");
  assert.equal(cruzadas.from, "08A09");
  const trasIntercambio = await store.getLotDetail(placed.lotId);
  assert.equal(trasIntercambio?.stocks.find((stock) => stock.stockId === origin.stockId)?.locationId, "08A06");
  assert.equal(trasIntercambio?.stocks.find((stock) => stock.stockId === paletaAjena.stockId)?.locationId, "08A09");
  const avisoIntercambio = (await store.getAvisosMovimiento())[0];
  assert.equal(avisoIntercambio?.intercambio, true);
  assert.equal(avisoIntercambio?.desde, "08A09");
  assert.equal(avisoIntercambio?.hasta, "08A06");
  await store.movePallet({
    stockId: origin.stockId,
    locationId: "08A09",
    observation: "El administrador deshace el intercambio.",
    intercambio: true,
    actor: { nombre: "Ana", rango: "administrador" },
  });
  assert.equal((await store.getAvisosMovimiento()).length, 2);
  const restauradas = await store.getLotDetail(placed.lotId);
  assert.equal(restauradas?.stocks.find((stock) => stock.stockId === origin.stockId)?.locationId, "08A09");
  assert.equal(restauradas?.stocks.find((stock) => stock.stockId === paletaAjena.stockId)?.locationId, "08A06");
  assert.equal((await store.getDashboard()).movements.some((movement) => movement.note === "08A07 → 08A09 · Observación: Se acomoda el rack."), true);
  const soya = await store.createProduct({ code: "MP-SOYA", name: "Aislado de soja", unit: "saco" });
  assert.equal(soya.allergen, true);
  const soyaAlias = await store.createProduct({ code: "MP-SOYA2", name: "Aislado de soya", unit: "saco" });
  assert.equal(soyaAlias.allergen, true);
  const soyaIn = await store.receive({
    lotId: "LT-SOYA-TEST",
    productId: soya.id,
    totalKg: 20,
    palletCount: 1,
    unitsPerPallet: 2,
    weightPerUnit: 10,
    exceptions: [],
    receivedAt: today,
    expiresAt: addDays(today, 40),
    documentRef: "SOYA",
    mode: "auto",
    rack: null,
    level: null,
    depth: null,
    locations: null,
    liberado: true,
  });
  const soyaDetail = await store.getLotDetail(soyaIn.lotId);
  assert.equal(soyaDetail?.stocks[0]?.pallet, 9);
  assert.equal(soyaDetail?.lot.allergen, true);
  assert.equal(soyaDetail?.product.allergen, true);
  assert.equal((await store.getLots("soja")).find((row) => row.id === soyaIn.lotId)?.allergen, true);
  const soja = await store.getInventario("soja");
  assert.equal(soja.balance?.entrado, 20);
  assert.equal(soja.balance?.despachado, 0);
  assert.equal(soja.balance?.real, 20);
  assert.equal(soja.balance?.measure, "kg");
  await store.dispatchByQr({ qr: soyaIn.lotId, units: 1, destination: "produccion" });
  const sojaParcial = await store.getInventario("Aislado de soja");
  assert.equal(sojaParcial.balance?.entrado, 20);
  assert.equal(sojaParcial.balance?.despachado, 10);
  assert.equal(sojaParcial.balance?.real, 10);
  assert.equal((await store.getInventario("soya")).balance, null);
  const soloLote = await store.getInventario(soyaIn.lotId);
  assert.equal(soloLote.rows.length, 1);
  assert.equal(soloLote.rows[0]?.id, soyaIn.lotId);
  assert.equal(soloLote.balance, null);
  assert.equal(soja.opciones.some((item) => item.tipo === "producto" && item.consulta === "MP-SOYA"), true);
  assert.equal(soja.opciones.some((item) => item.tipo === "lote" && item.consulta === soyaIn.lotId), true);
  await store.unblockSlots(["16A01", "16B01", "16C01"]);
  await assert.rejects(
    () =>
      store.receive(
        reception(1, 10, {
          totalKg: 20,
          palletCount: 1,
          unitsPerPallet: 1,
          exceptions: [{ count: 1, units: 1, weightPerUnit: 10 }],
          mode: "slots",
          locations: ["16A01", "16C01"],
        }),
      ),
    (error: unknown) => error instanceof store.StoreError && /nivel A/i.test(error.message),
  );
  const parcialEnPasillo = await store.receive(
    reception(1, 10, {
      totalKg: 20,
      palletCount: 1,
      unitsPerPallet: 1,
      exceptions: [{ count: 1, units: 1, weightPerUnit: 10 }],
      mode: "slots",
      locations: ["16A01", "PASILLO-4"],
    }),
  );
  assert.deepEqual(
    (await store.getLotDetail(parcialEnPasillo.lotId))?.stocks.map((stock) => stock.locationId),
    ["16A01", "PASILLO-4"],
  );
  const normalEnC = await store.receive(reception(1, 10, { mode: "slots", locations: ["16C01"] }));
  assert.equal((await store.getLotDetail(normalEnC.lotId))?.stocks[0]?.locationId, "16C01");
  assert.match(soyaDetail?.movements[0]?.note ?? "", /al[eé]rgeno/i);
  const plain = await store.createProduct({ code: "MP-SAL", name: "Sal", unit: "saco", allergen: false });
  assert.equal(plain.allergen, false);
  await assert.rejects(
    () => store.setProductAllergen({ productId: soya.id, allergen: false }),
    (error: unknown) => error instanceof store.StoreError && /crear/i.test(error.message),
  );
  const followed = await store.previewQrDispatch(`${placed.lotId}|08A07|07`);
  assert.equal(followed.locationId, "08A09");
  assert.equal(followed.printedLocationId, "08A07");
  const stayed = await store.previewQrDispatch(`${placed.lotId}|08A06|08`);
  assert.equal(stayed.locationId, "08A06");
  assert.equal(stayed.printedLocationId, null);
  await assert.rejects(
    () => store.previewQrDispatch(`${placed.lotId}|08A07`),
    (error: unknown) => error instanceof store.StoreError && /saldo/i.test(error.message),
  );
  await store.unblockSlots(["12A01", "12A02", "12A03"]);
  const occupiedBefore = (await store.getReceptionContext()).capacity.occupied;
  const tape = (await store.getProductCatalog()).find((item) => item.code === "MECM00189");
  assert.equal(tape?.packaging, true);
  assert.equal(tape?.measure, "m");
  assert.equal(tape?.name, "Cinta de Embalar");
  await assert.rejects(
    () =>
      store.receive(
        reception(1, 1, {
          exceptions: [{ count: 0, units: 2, weightPerUnit: 1 }],
          totalKg: 3,
          palletCount: 1,
          unitsPerPallet: 1,
          lotId: "LT-TST-RECH-RIDER",
        }),
      ),
    (error: unknown) => error instanceof store.StoreError && /sobrante/i.test(error.message),
  );
  assert.ok(tape);
  const packed = await store.receive({
    lotId: "LT-CINTA-TEST",
    productId: tape.id,
    totalKg: 11.5,
    palletCount: 1,
    unitsPerPallet: 10,
    weightPerUnit: 1,
    exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5 }],
    receivedAt: today,
    expiresAt: addDays(today, 40),
    documentRef: "CINTA",
    mode: "slots",
    rack: null,
    level: null,
    depth: null,
    locations: ["12A01"],
    riderLocation: "12A01",
    liberado: true,
  });
  const packedDetail = await store.getLotDetail(packed.lotId);
  assert.equal(packedDetail?.lot.measure, "m");
  assert.equal(packedDetail?.stocks.filter((stock) => stock.locationId === "12A01").length, 2);
  assert.equal(packedDetail?.stocks.some((stock) => stock.shared), true);
  assert.equal((await store.getReceptionContext()).capacity.occupied, occupiedBefore + 1);
  assert.equal(medidaDe({ code: "MECM00351", measure: "u" }), "m");
  assert.equal(medidaDe({ code: "MECM00353", measure: "u" }), "m");
  const enPasilloSobrante = await store.receive({
    lotId: "LT-CINTA-PAS",
    productId: tape.id,
    totalKg: 11.5,
    palletCount: 1,
    unitsPerPallet: 10,
    weightPerUnit: 1,
    exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5 }],
    receivedAt: today,
    expiresAt: addDays(today, 40),
    documentRef: "CINTA-P",
    mode: "slots",
    rack: null,
    level: null,
    depth: null,
    locations: ["PASILLO-7"],
    riderLocation: "PASILLO-7",
    liberado: true,
  });
  const sobrantePasillo = await store.getLotDetail(enPasilloSobrante.lotId);
  assert.equal(sobrantePasillo?.stocks.filter((stock) => stock.locationId === "PASILLO-7").length, 2);
  assert.equal(sobrantePasillo?.stocks.some((stock) => stock.shared === true && stock.locationId === "PASILLO-7"), true);
  const sobranteAparte = await store.receive({
    lotId: "LT-CINTA-APARTE",
    productId: tape.id,
    totalKg: 13,
    palletCount: 1,
    unitsPerPallet: 10,
    weightPerUnit: 1,
    exceptions: [
      { count: 0, units: 2, weightPerUnit: 1, location: "PASILLO-8" },
      { count: 0, units: 1, weightPerUnit: 1, location: "12A03" },
    ],
    receivedAt: today,
    expiresAt: addDays(today, 40),
    documentRef: "CINTA-APARTE",
    mode: "slots",
    rack: null,
    level: null,
    depth: null,
    locations: ["PASILLO-6"],
    riderLocation: null,
    liberado: true,
  });
  const detalleAparte = await store.getLotDetail(sobranteAparte.lotId);
  assert.equal(detalleAparte?.stocks.some((stock) => stock.shared === true && stock.locationId === "PASILLO-8"), true);
  assert.equal(detalleAparte?.stocks.some((stock) => stock.shared === true && stock.locationId === "12A03"), true);
  assert.equal(detalleAparte?.stocks.some((stock) => stock.shared !== true && stock.locationId === "PASILLO-6"), true);
  const proveedorSobrante = await store.createSupplier({ name: "Empaque prueba sobrante" });
  const grupoSobrante = await store.recibirConMateriales({
    supplierId: proveedorSobrante.id,
    receivedAt: today,
    host: {
      productId: tape.id,
      lotId: "LT-CINTA-HOST",
      expiresAt: "N/A",
      totalKg: 10,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [],
      locations: ["PASILLO-5"],
      riderLocation: null,
      arreglos: [],
    },
    materiales: [{
      productId: tape.id,
      lotId: "LT-CINTA-DOS",
      expiresAt: "N/A",
      donde: "propia",
      totalKg: 11.5,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5 }],
      locations: ["PASILLO-4"],
      riderLocation: "PASILLO-4",
      arreglos: [],
    }],
  });
  assert.equal(grupoSobrante.lotIds.includes("LT-CINTA-DOS"), true);
  assert.equal(grupoSobrante.lineas.length, 2);
  assert.equal(grupoSobrante.lineas[0]?.lotId, "LT-CINTA-HOST");
  assert.equal(grupoSobrante.lineas[1]?.lotId, "LT-CINTA-DOS");
  assert.equal(grupoSobrante.lineas[1]?.hojas, 2);
  const detalleDos = await store.getLotDetail("LT-CINTA-DOS");
  assert.equal(detalleDos?.stocks.filter((stock) => stock.locationId === "PASILLO-4").length, 2);
  assert.equal(detalleDos?.stocks.some((stock) => stock.shared === true && stock.locationId === "PASILLO-4"), true);
  const sobreHost = await store.recibirConMateriales({
    supplierId: proveedorSobrante.id,
    receivedAt: today,
    host: {
      productId: tape.id,
      lotId: "LT-CINTA-HOST2",
      expiresAt: "N/A",
      totalKg: 10,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [],
      locations: ["PASILLO-3"],
      riderLocation: null,
      arreglos: [],
    },
    materiales: [{
      productId: tape.id,
      lotId: "LT-CINTA-TRES",
      expiresAt: "N/A",
      donde: "propia",
      totalKg: 11.5,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5 }],
      locations: ["PASILLO-9"],
      riderLocation: "PASILLO-3",
      arreglos: [],
    }],
  });
  assert.equal(sobreHost.lotIds.includes("LT-CINTA-TRES"), true);
  const detalleTres = await store.getLotDetail("LT-CINTA-TRES");
  assert.equal(detalleTres?.stocks.some((stock) => stock.shared === true && stock.locationId === "PASILLO-3"), true);
  const sobranteEnOtroPasillo = await store.recibirConMateriales({
    supplierId: proveedorSobrante.id,
    receivedAt: today,
    host: {
      productId: tape.id,
      lotId: "LT-CINTA-HOST3",
      expiresAt: "N/A",
      totalKg: 10,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [],
      locations: ["PASILLO-2"],
      riderLocation: null,
      arreglos: [],
    },
    materiales: [{
      productId: tape.id,
      lotId: "LT-CINTA-RECH2",
      expiresAt: "N/A",
      donde: "propia",
      totalKg: 11.5,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5, location: "PASILLO-9" }],
      locations: ["PASILLO-1"],
      riderLocation: null,
      arreglos: [],
    }],
  });
  assert.equal(sobranteEnOtroPasillo.lotIds.includes("LT-CINTA-RECH2"), true);
  const detalleOtroPasillo = await store.getLotDetail("LT-CINTA-RECH2");
  assert.equal(detalleOtroPasillo?.stocks.some((stock) => stock.shared === true && stock.locationId === "PASILLO-9"), true);
  assert.equal(detalleOtroPasillo?.stocks.some((stock) => stock.shared !== true && stock.locationId === "PASILLO-1"), true);
  const mismaEnPasillo = await store.recibirConMateriales({
    supplierId: proveedorSobrante.id,
    receivedAt: today,
    host: {
      productId: tape.id,
      lotId: "LT-MISMA-PAS-A",
      expiresAt: "N/A",
      totalKg: null,
      palletCount: null,
      unitsPerPallet: null,
      weightPerUnit: null,
      exceptions: [],
      locations: ["PASILLO-7"],
      riderLocation: null,
      arreglos: [{ paquetes: 2, rollos: 5, cada: 1, total: null, confirmar: false }],
    },
    materiales: [
      {
        productId: tape.id,
        lotId: "LT-MISMA-PAS-B",
        expiresAt: "N/A",
        donde: "misma",
        totalKg: null,
        palletCount: null,
        unitsPerPallet: null,
        weightPerUnit: null,
        exceptions: [],
        locations: [],
        riderLocation: null,
        arreglos: [{ paquetes: 1, rollos: 4, cada: 2, total: null, confirmar: false }],
      },
      {
        productId: tape.id,
        lotId: "LT-MISMA-PAS-C",
        expiresAt: "N/A",
        donde: "misma",
        totalKg: null,
        palletCount: null,
        unitsPerPallet: null,
        weightPerUnit: null,
        exceptions: [],
        locations: [],
        riderLocation: null,
        arreglos: [{ paquetes: 1, rollos: 3, cada: 1, total: null, confirmar: false }],
      },
    ],
  });
  assert.deepEqual([...mismaEnPasillo.lotIds].sort(), ["LT-MISMA-PAS-A", "LT-MISMA-PAS-B", "LT-MISMA-PAS-C"]);
  for (const lote of ["LT-MISMA-PAS-A", "LT-MISMA-PAS-B", "LT-MISMA-PAS-C"]) {
    const puestos = (await store.getLotDetail(lote))?.stocks ?? [];
    assert.equal(puestos.length, 1);
    assert.equal(puestos[0]?.locationId, "PASILLO-7");
    assert.equal(puestos[0]?.temporary, true);
    assert.equal((await store.getAvisosPasillo()).find((aviso) => aviso.lotId === lote)?.paletas, 1);
  }
  await store.unblockSlots(["14A40"]);
  await assert.rejects(
    () => store.ordenarDesdePasillo({ lotId: "LT-MISMA-PAS-A", locations: ["14A40"] }),
    (error: unknown) => error instanceof store.StoreError && /retenido/i.test(error.message),
  );
  for (const lote of ["LT-MISMA-PAS-A", "LT-MISMA-PAS-B", "LT-MISMA-PAS-C"]) {
    if ((await store.getLotDetail(lote))?.lot.liberado === false) await store.liberarLote(lote);
  }
  const mismaOrdenada = await store.ordenarDesdePasillo({ lotId: "LT-MISMA-PAS-B", locations: ["14A40"] });
  assert.equal(mismaOrdenada.moved, 1);
  assert.equal(mismaOrdenada.left, 0);
  for (const lote of ["LT-MISMA-PAS-A", "LT-MISMA-PAS-B", "LT-MISMA-PAS-C"]) {
    const puestos = (await store.getLotDetail(lote))?.stocks ?? [];
    assert.equal(puestos[0]?.locationId, "14A40");
    assert.equal(puestos[0]?.temporary, false);
    assert.equal((await store.getAvisosPasillo()).some((aviso) => aviso.lotId === lote), false);
  }
  await store.deleteSupplier(proveedorSobrante.id);
  await assert.rejects(
    () => store.receive({
      lotId: "LT-CINTA-RECH",
      productId: tape.id,
      totalKg: 11.5,
      palletCount: 1,
      unitsPerPallet: 10,
      weightPerUnit: 1,
      exceptions: [{ count: 0, units: 3, weightPerUnit: 0.5, location: "99Z99" }],
      receivedAt: today,
      expiresAt: addDays(today, 40),
      documentRef: "CINTA-2",
      mode: "slots",
      rack: null,
      level: null,
      depth: null,
      locations: ["PASILLO-6"],
      riderLocation: null,
      liberado: true,
    }),
    (error: unknown) => error instanceof store.StoreError && /sobrante/i.test(error.message),
  );
  const host = packedDetail?.stocks.find((stock) => !stock.shared);
  assert.ok(host);
  await store.movePallet({ stockId: host.stockId, locationId: "12A02", observation: "El sobrante acompaña a su paleta." });
  const followedRider = await store.getLotDetail(packed.lotId);
  assert.equal(followedRider?.stocks.every((stock) => stock.locationId === "12A02"), true);
  await store.unblockSlots(["12A04"]);
  const sinFecha = await store.receive({
    lotId: "LT-TST-NA",
    productId: tape.id,
    totalKg: 10,
    palletCount: 1,
    unitsPerPallet: 10,
    weightPerUnit: 1,
    exceptions: [],
    receivedAt: today,
    expiresAt: "N/A",
    documentRef: "NA",
    mode: "slots",
    rack: null,
    level: null,
    depth: null,
    locations: ["12A04"],
    liberado: true,
  });
  assert.equal((await store.getLotDetail(sinFecha.lotId))?.lot.expiresAt, "N/A");
  const riderQr = await store.previewQrDispatch(`${packed.lotId}|12A01|00`);
  assert.equal(riderQr.locationId, "12A02");
  assert.equal(riderQr.shared, true);
  assert.equal(riderQr.comparteCasillero, true);
  const saleRider = await store.dispatchByQr({ qr: `${packed.lotId}|12A01|00`, units: riderQr.units, destination: "produccion" });
  assert.equal(saleRider.freed, true);
  const notaRider = (await store.getHistory("salida")).find((row) => row.lotId === packed.lotId)?.note ?? "";
  assert.match(notaRider, /sigue ocupada/);
  const fromOldQr = await store.dispatchByQr({ qr: `${placed.lotId}|08A07|07`, units: 1, destination: "produccion" });
  assert.equal(fromOldQr.locationId, "08A09");
  assert.equal(fromOldQr.freed, true);

  const trayRows = (await store.getDispatch(null)).rows.filter((row) => !row.expired && row.units >= 3);
  const target = trayRows[0];
  assert.ok(target);
  const before = target.units;
  const pedido = await store.requestExit({
    stockId: target.stockId,
    units: 1,
    destination: "venta",
    requestedBy: "Pesador",
    observation: target.recommended ? "" : "La paleta recomendada no está a mano.",
  });
  assert.equal((await store.getDispatch(null)).rows.find((row) => row.stockId === target.stockId)?.units, before - 1);
  assert.equal((await store.getLotDetail(target.lotId))?.stocks.find((stock) => stock.stockId === target.stockId)?.units, before);
  const conBandeja = (await store.getDispatch(target.productId)).rows.filter((row) => !row.expired);
  assert.equal(conBandeja.find((row) => row.stockId === target.stockId)?.priority, null);
  const siguiente = conBandeja.find((row) => !row.reserved && !row.retenido);
  if (siguiente) {
    assert.equal(siguiente.recommended, true);
    assert.equal(conBandeja.find((row) => !row.reserved)?.priority, 1);
  }
  await assert.rejects(
    () => store.requestExit({ stockId: target.stockId, units: before, destination: "venta", requestedBy: "Pesador" }),
    (error: unknown) => error instanceof store.StoreError && /bandeja|saldo/i.test(error.message),
  );
  const salidasAntes = (await store.getHistory("salida")).length;
  await store.decideExit({ id: pedido.id, decision: "rechazada", decidedBy: "Calidad" });
  const devuelta = (await store.getDispatch(null)).rows.find((row) => row.stockId === target.stockId);
  assert.equal(devuelta?.units, before);
  assert.equal(devuelta?.reserved, false);
  assert.equal(devuelta?.priority, target.priority);
  assert.equal((await store.getLotDetail(target.lotId))?.stocks.find((stock) => stock.stockId === target.stockId)?.units, before);
  const rechazada = (await store.getExitTray()).recent.find((item) => item.id === pedido.id);
  assert.equal(rechazada?.destination, "venta");
  assert.equal(rechazada?.devuelta, true);
  assert.equal((await store.getHistory("salida")).length, salidasAntes);
  const pedidoOk = await store.requestExit({
    stockId: target.stockId,
    units: 1,
    destination: "produccion",
    requestedBy: "Pesador",
    observation: target.recommended ? "" : "La paleta recomendada no está a mano.",
  });
  const approved = await store.decideExit({ id: pedidoOk.id, decision: "aprobada", decidedBy: "Calidad" });
  assert.ok(approved.partialLabelId);
  assert.equal((await store.getLotDetail(target.lotId))?.stocks.find((stock) => stock.stockId === target.stockId)?.units, before - 1);
  assert.equal((await store.getExitTray()).pending.length, 0);
  const otra = (await store.getDispatch(null)).rows.find((row) => !row.expired && row.recommended === false && row.units > 0);
  assert.ok(otra);
  await assert.rejects(
    () => store.requestExit({ stockId: otra.stockId, units: 1, destination: "venta", requestedBy: "Pesador" }),
    (error: unknown) => error instanceof store.StoreError && /observaci/i.test(error.message),
  );

  const temporal = await store.createProduct({ code: "MP-TMP", name: "Temporal", unit: "caja" });
  await store.deleteProduct(temporal.id);
  await assert.rejects(
    () => store.deleteProduct(temporal.id),
    (error: unknown) => error instanceof store.StoreError && /encontr/i.test(error.message),
  );
  await assert.rejects(
    () => store.deleteProduct(product.id),
    (error: unknown) => error instanceof store.StoreError && /recepciones/i.test(error.message),
  );
  const proveedor = await store.createSupplier({ name: "Molinos del Centro" });
  const editado = await store.updateSupplier({ id: proveedor.id, name: "Molinos del Centro C.A." });
  assert.equal(editado.name, "Molinos del Centro C.A.");
  const recibido = await store.receive({ ...reception(1, 1), supplierId: proveedor.id, documentRef: "" });
  assert.equal((await store.getLotDetail(recibido.lotId))?.lot.proveedor, "Molinos del Centro C.A.");
  assert.equal((await store.getLotDetail(recibido.lotId))?.lot.documentRef, "Molinos del Centro C.A.");
  const planilla = await store.datosParaPlanilla(recibido.lotId);
  assert.equal(planilla?.proveedor, "Molinos del Centro C.A.");
  await store.deleteSupplier(proveedor.id);
  assert.equal((await store.listSuppliers()).some((item) => item.id === proveedor.id), false);
  assert.equal((await store.getLotDetail(recibido.lotId))?.lot.proveedor, "Molinos del Centro C.A.");
  assert.equal((await store.listarImpresiones()).length, 0);
  assert.equal((await store.getLotDetail(recibido.lotId))?.impresiones, 0);
  await store.registrarImpresion({ lotIds: [recibido.lotId, recibido.lotId.toLowerCase()] });
  assert.equal((await store.getLotDetail(recibido.lotId))?.impresiones, 1);
  const impresiones = await store.listarImpresiones();
  assert.equal(impresiones.length, 1);
  assert.equal(impresiones[0]?.lotId, recibido.lotId);
  assert.equal(impresiones[0]?.productCode, (await store.getLotDetail(recibido.lotId))?.product.code);
  await assert.rejects(() => store.registrarImpresion({ lotIds: ["NO-EXISTE-999"] }), /lote/i);
  assert.equal((await store.listarImpresiones()).length, 1);

  await store.unblockSlots(["15A01", "15A02", "15A03"]);
  const enPasillo = await store.receive(
    reception(1, 5, {
      palletCount: 2,
      unitsPerPallet: 1,
      totalKg: 10,
      mode: "slots",
      locations: ["PASILLO-8", "PASILLO-8"],
    }),
  );
  const ordenado = await store.ordenarDesdePasillo({ lotId: enPasillo.lotId, locations: ["15A02", "15A01"] });
  assert.equal(ordenado.moved, 2);
  assert.equal(ordenado.left, 0);
  const puestos = (await store.getLotDetail(enPasillo.lotId))?.stocks ?? [];
  assert.equal(puestos[0]?.locationId, "15A02");
  assert.equal(puestos[1]?.locationId, "15A01");
  assert.equal(puestos[0]?.temporary, false);
  assert.equal((await store.getAvisosPasillo()).some((aviso) => aviso.lotId === enPasillo.lotId), false);
  assert.equal((await store.datosParaPlanilla(enPasillo.lotId))?.labels.find((label) => label.pallet === puestos[0]?.pallet)?.locationId, "15A02");
  await assert.rejects(
    () => store.ordenarDesdePasillo({ lotId: enPasillo.lotId, locations: ["15A03"] }),
    (error: unknown) => error instanceof store.StoreError && /pasillo/i.test(error.message),
  );
  const queda = await store.receive(
    reception(1, 5, {
      palletCount: 2,
      unitsPerPallet: 1,
      totalKg: 10,
      mode: "slots",
      locations: ["PASILLO-2", "PASILLO-2"],
    }),
  );
  const parcial = await store.ordenarDesdePasillo({ lotId: queda.lotId, locations: ["15A03"] });
  assert.equal(parcial.moved, 1);
  assert.equal(parcial.left, 1);
  assert.equal((await store.getAvisosPasillo()).find((aviso) => aviso.lotId === queda.lotId)?.paletas, 1);
  await assert.rejects(
    () => store.ordenarDesdePasillo({ lotId: queda.lotId, locations: ["15A03"] }),
    (error: unknown) => error instanceof store.StoreError && /ya tiene/i.test(error.message),
  );

  await store.unblockSlots(["16D01"]);
  const retenido = await store.receive(
    reception(2, 10, { lotId: "LT-TST-RETENIDO", mode: "slots", locations: ["16D01"], totalKg: 20, liberado: false }),
  );
  assert.equal((await store.getLotDetail(retenido.lotId))?.lot.liberado, false);
  assert.equal((await store.getLotesRetenidos()).some((row) => row.id === retenido.lotId), true);
  const stockRetenido = (await store.getLotDetail(retenido.lotId))?.stocks[0]?.stockId ?? "";
  await assert.rejects(
    () => store.requestExit({ stockId: stockRetenido, units: 1, destination: "produccion", requestedBy: "Prueba", observation: "No debe salir." }),
    (error: unknown) => error instanceof store.StoreError && /retenido/i.test(error.message),
  );
  await assert.rejects(
    () => store.movePallet({ stockId: stockRetenido, locationId: "16D02", observation: "No debe moverse." }),
    (error: unknown) => error instanceof store.StoreError && /retenido/i.test(error.message),
  );
  const pedidoDescarte = await store.requestExit({ stockId: stockRetenido, units: 1, destination: "descarte", requestedBy: "Prueba" });
  assert.ok(pedidoDescarte.id);
  await store.liberarLote(retenido.lotId);
  assert.equal((await store.getLotDetail(retenido.lotId))?.lot.liberado, true);
  assert.equal((await store.getLotesRetenidos()).some((row) => row.id === retenido.lotId), false);
  const salida = await store.requestExit({ stockId: stockRetenido, units: 1, destination: "produccion", requestedBy: "Prueba", observation: "El lote ya está liberado." });
  assert.ok(salida.id);

  await store.unblockSlots(["15D40"]);
  const porKilos = await store.receive(reception(4, 25, { lotId: "LT-KILOS", locations: ["15D40"], mode: "slots", documentRef: "KILOS" }));
  const stockKilos = (await store.getLotDetail(porKilos.lotId))?.stocks[0];
  assert.ok(stockKilos);
  await assert.rejects(
    () => store.requestExit({ stockId: stockKilos.stockId, cantidad: 200, destination: "produccion", requestedBy: "Prueba", observation: "De más." }),
    (error: unknown) => error instanceof store.StoreError && /saldo/i.test(error.message),
  );
  const pedidoKilos = await store.requestExit({
    stockId: stockKilos.stockId,
    cantidad: 62.5,
    destination: "produccion",
    requestedBy: "Prueba",
    observation: "Sale por kilos.",
  });
  const pendienteKilos = (await store.getExitTray()).pending.find((item) => item.id === pedidoKilos.id);
  assert.equal(pendienteKilos?.units, 2.5);
  assert.equal(pendienteKilos?.weight, 62.5);
  const aprobadoKilos = await store.decideExit({ id: pedidoKilos.id, decision: "aprobada", decidedBy: "Calidad" });
  assert.equal(aprobadoKilos.freed, false);
  assert.ok(aprobadoKilos.partialLabelId);
  assert.equal((await store.getLotDetail(porKilos.lotId))?.stocks[0]?.units, 1.5);
  const restoKilos = await store.requestExit({
    stockId: stockKilos.stockId,
    cantidad: 37.5,
    destination: "produccion",
    requestedBy: "Prueba",
    observation: "Sale el resto de la paleta.",
  });
  const completoKilos = await store.decideExit({ id: restoKilos.id, decision: "aprobada", decidedBy: "Calidad" });
  assert.equal(completoKilos.freed, true);
  assert.equal((await store.getLotDetail(porKilos.lotId))?.stocks.length, 0);

  const proveedorEdicion = await store.createSupplier({ name: "Proveedor edición" });
  await assert.rejects(
    () => store.receive({ ...reception(4, 25, { lotId: "LT-NUM-MAL", palletCount: 2, unitsPerPallet: 2, mode: "slots", locations: ["PASILLO-8", "PASILLO-8"] }), supplierId: proveedorEdicion.id, numeroRecepcion: "12345" }),
    (error: unknown) => error instanceof store.StoreError && /6 dígitos/i.test(error.message),
  );
  const aEditar = await store.receive({ ...reception(4, 25, { lotId: "LT-EDIT-HOST", palletCount: 2, unitsPerPallet: 2, mode: "slots", locations: ["PASILLO-8", "PASILLO-8"] }), supplierId: proveedorEdicion.id, numeroRecepcion: "100001" });
  assert.deepEqual((await store.getLotDetail(aEditar.lotId))?.lot.numerosRecepcion, ["100001"]);
  await assert.rejects(
    () => store.receive({ ...reception(4, 25, { lotId: "LT-NUM-REPETIDO", palletCount: 2, unitsPerPallet: 2, mode: "slots", locations: ["PASILLO-8", "PASILLO-8"] }), supplierId: proveedorEdicion.id, numeroRecepcion: "100001" }),
    (error: unknown) => error instanceof store.StoreError && /100001 ya está registrado en el lote LT-EDIT-HOST/.test(error.message),
  );
  assert.equal(await store.getLotDetail("LT-NUM-REPETIDO"), null);
  const paletasAntes = ((await store.getLotDetail(aEditar.lotId))?.stocks ?? []).map((stock) => stock.pallet).sort();
  const edicionBase = { ...reception(4, 25, { lotId: "LT-EDIT-HOST", palletCount: 2, unitsPerPallet: 2, mode: "slots", locations: ["PASILLO-6", "PASILLO-6"] }), supplierId: proveedorEdicion.id, reemplaza: "LT-EDIT-HOST", numeroRecepcion: "100001" };
  const nuevoMaterial = {
    productId: tape.id,
    lotId: "LT-EDIT-NUEVO",
    expiresAt: "N/A",
    donde: "propia" as const,
    totalKg: 10,
    palletCount: 1,
    unitsPerPallet: 10,
    weightPerUnit: 1,
    exceptions: [],
    locations: ["PASILLO-6"],
    riderLocation: null,
    arreglos: [],
  };
  await assert.rejects(
    () => store.editarRecepcionConMateriales({ host: edicionBase, materiales: [{ ...nuevoMaterial, donde: "misma" }] }),
    (error: unknown) => error instanceof store.StoreError && /propias paletas/i.test(error.message),
  );
  const editadoConMaterial = await store.editarRecepcionConMateriales({ host: edicionBase, materiales: [nuevoMaterial] });
  assert.deepEqual(editadoConMaterial.lineas.map((linea) => linea.lotId), ["LT-EDIT-HOST", "LT-EDIT-NUEVO"]);
  const hostEditado = await store.getLotDetail("LT-EDIT-HOST");
  assert.deepEqual(hostEditado?.stocks.map((stock) => stock.pallet).sort(), paletasAntes);
  assert.equal(hostEditado?.stocks.every((stock) => stock.locationId === "PASILLO-6"), true);
  const loteNuevo = await store.getLotDetail("LT-EDIT-NUEVO");
  assert.equal(loteNuevo?.stocks.length, 1);
  assert.equal(loteNuevo?.lot.liberado, false);
  assert.equal(loteNuevo?.lot.proveedor, proveedorEdicion.name);
  assert.deepEqual(hostEditado?.lot.numerosRecepcion, ["100001"]);
  assert.deepEqual(loteNuevo?.lot.numerosRecepcion, ["100001"]);
  await assert.rejects(
    () => store.recibirConMateriales({ supplierId: proveedorEdicion.id, receivedAt: edicionBase.receivedAt, numeroRecepcion: "100001", host: { ...nuevoMaterial, lotId: "LT-NUM-GRUPO", locations: ["PASILLO-6"] }, materiales: [{ ...nuevoMaterial, lotId: "LT-NUM-GRUPO-2" }] }),
    (error: unknown) => error instanceof store.StoreError && /ya está registrado/.test(error.message),
  );
  assert.equal(await store.getLotDetail("LT-NUM-GRUPO"), null);
  const renumerado = await store.receive({ ...edicionBase, numeroRecepcion: "100002" });
  assert.deepEqual((await store.getLotDetail(renumerado.lotId))?.lot.numerosRecepcion, ["100002"]);

  const borrable = await store.receive(reception(4, 25, { lotId: "LT-BORRAR", palletCount: 2, unitsPerPallet: 2, documentRef: "BORRAR" }));
  const stocksBorrable = (await store.getLotDetail(borrable.lotId))?.stocks ?? [];
  assert.equal(stocksBorrable.length, 2);
  await store.requestExit({ stockId: stocksBorrable[0]!.stockId, units: 1, destination: "produccion", requestedBy: "Prueba", observation: "Pendiente." });
  const resumenBorrar = await store.getResumenEliminacionLote("lt-borrar");
  assert.equal(resumenBorrar?.paletas, 2);
  assert.equal(resumenBorrar?.salidasPendientes, 1);
  const admin = { nombre: "Admin Prueba", rango: "administrador" };
  await assert.rejects(
    () => store.eliminarLote({ lotId: "LT-BORRAR", confirmacion: "LT-OTRO", motivo: "Cargado por error", actor: admin }),
    (error: unknown) => error instanceof store.StoreError && /número de lote exacto/i.test(error.message),
  );
  await assert.rejects(
    () => store.eliminarLote({ lotId: "LT-BORRAR", confirmacion: "LT-BORRAR", motivo: " ", actor: admin }),
    (error: unknown) => error instanceof store.StoreError && /motivo/i.test(error.message),
  );
  await assert.rejects(
    () => store.eliminarLote({ lotId: "LT-BORRAR", confirmacion: "LT-BORRAR", motivo: "Cargado por error", actor: { nombre: "Pesador", rango: "pesador" } }),
    (error: unknown) => error instanceof store.StoreError && /administrador/i.test(error.message),
  );
  const borrado = await store.eliminarLote({ lotId: "lt-borrar", confirmacion: "lt-borrar", motivo: "Cargado por error", actor: admin });
  assert.equal(borrado.paletas, 2);
  assert.equal(await store.getLotDetail("LT-BORRAR"), null);
  assert.equal((await store.getExitTray()).pending.some((item) => item.lotId === "LT-BORRAR"), false);
  const ocupadas = new Set((await store.listOcupacion()).occupied);
  assert.equal(borrado.ubicaciones.some((id) => ocupadas.has(id)), false);
  const registro = (await store.getDashboard()).movements.find((movement) => movement.type === "eliminacion");
  assert.ok(registro);
  assert.equal(registro.lotId, null);
  assert.match(registro.note, /LT-BORRAR.*Admin Prueba.*Motivo: Cargado por error/);

  delete process.env.ALMACEN_EMPTY;
  process.env.ALMACEN_DATA_PATH = path.join(dir, "semilla.json");
  const dash = (await store.getDashboard());
  assert.equal(dash.capacity.max, 2688);
  assert.equal(dash.capacity.occupied, 3);
  assert.equal(dash.alerts.retenidos, 0);
  assert.equal(dash.capacity.blocked, 27);
  assert.equal(dash.capacity.free, 2658);
  assert.equal(dash.capacity.occupied + dash.capacity.free + dash.capacity.blocked, 2688);
  assert.deepEqual(dash.totales, { kg: 1235, m: 0, u: 0 });
  assert.deepEqual((await store.getMap(1)).rackTotales, { kg: 1000, m: 0, u: 0 });
  assert.equal(dash.pasillo.length, 1);
  assert.equal(dash.alerts.expired, 1);
  assert.equal(dash.alerts.soon, 1);
  const ctx = (await store.getReceptionContext());
  assert.equal(ctx.suggestion, "01A01");
  const salProducto = ctx.products.find((item) => item.code === "MP-0108");
  assert.ok(salProducto);
  const filasSal = (await store.getDispatch(salProducto.id)).rows;
  assert.deepEqual(filasSal.map((row) => row.locationId), ["01A05"]);
  assert.equal(filasSal[0]?.recommended, true);
  console.log("reglas ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
