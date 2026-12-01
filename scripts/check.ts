import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { addDays, todayISO } from "../lib/dates";
import { lotQrPayload, parseLotQr, partialQrPayload } from "../lib/qr";
import { MAX_CAPACITY, allLocationIds, rankFefo, resolveAssignment, round3 } from "../lib/warehouse";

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
assert.equal(lotQrPayload("lt-1", "01a01", 3), "LT-1|01A01|03");
assert.deepEqual(parseLotQr("LT-1|01A01|03"), { lotId: "LT-1", locationId: "01A01", pallet: 3 });
assert.equal(parseLotQr("LT-1|01A01").pallet, null);
assert.throws(() => parseLotQr("PARCIAL|SP-1|LT-1|01A01|01|2|25.000|50.000"), /parcial/i);

async function main() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "almacen-"));
  process.env.ALMACEN_DATA_PATH = path.join(dir, "vacio.json");
  process.env.ALMACEN_EMPTY = "1";
  const store = await import("../lib/store");
  const product = await store.createProduct({ code: "MP-1", name: "Prueba", unit: "saco" });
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
    } = {},
  ) => ({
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
  });

  await assert.rejects(
    () => store.receive(reception(2, 10, { mode: "pasillo" })),
    (error: unknown) => error instanceof store.StoreError && /libres/i.test(error.message),
  );

  const first = await store.receive(reception(2, 10));
  assert.equal(first.locationId, "01A01");
  const firstLabel = (await store.getLabels()).find((label) => label.lotId === first.lotId && label.locationId === "01A01");
  assert.equal(firstLabel?.units, 2);
  assert.equal(firstLabel?.pallet, 1);
  assert.equal((await store.getHistory("entrada")).some((row) => row.lotId === first.lotId), true);
  await assert.rejects(
    () => store.receive(reception(2, 10, { totalKg: 999 })),
    (error: unknown) => error instanceof store.StoreError && /arreglo/i.test(error.message),
  );

  await store.blockSlots(
    allLocationIds().filter((id) => id !== "01A01"),
    "Prueba de capacidad",
  );
  const parked = await store.receive(reception(3, 10, { documentRef: "T-2" }));
  assert.equal(parked.locationId, "PASILLO");
  assert.equal(parked.temporary, true);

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
      palletCount: 3,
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
  assert.equal((await store.getLotDetail(batch.lotId))?.weightAvailable, 1750);
  await assert.rejects(
    () => store.dispatchByQr({ qr: batch.lotId, units: 1 }),
    (error: unknown) => error instanceof store.StoreError && /paletas/i.test(error.message),
  );
  await store.dispatchByQr({ qr: `${batch.lotId}|08A04|03`, units: 30 });
  assert.equal((await store.getLotDetail(batch.lotId))?.stocks.some((stock) => stock.locationId === "08A04"), false);
  assert.equal((await store.getHistory("salida")).find((row) => row.lotId === batch.lotId && row.locationId === "08A04")?.weight, 750);
  const slotHistory = (await store.getSlotHistory("08A04"));
  assert.equal(slotHistory?.stays[0]?.status, "salida");
  assert.equal(slotHistory?.stays[0]?.palletLabel, "3 de 3");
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
  await assert.rejects(
    () =>
      store.receive(
        reception(1, 10, {
          palletCount: 2,
          unitsPerPallet: 1,
          totalKg: 20,
          mode: "slots",
          locations: ["08A08", "PASILLO"],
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
  const shifted = await store.movePallet({ stockId: origin.stockId, locationId: "08A09" });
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
  assert.equal((await store.getDashboard()).movements.some((movement) => movement.note === "08A07 → 08A09"), true);

  delete process.env.ALMACEN_EMPTY;
  process.env.ALMACEN_DATA_PATH = path.join(dir, "semilla.json");
  const dash = (await store.getDashboard());
  assert.equal(dash.capacity.max, 2688);
  assert.equal(dash.capacity.occupied, 6);
  assert.equal(dash.capacity.blocked, 27);
  assert.equal(dash.capacity.free, 2655);
  assert.equal(dash.capacity.occupied + dash.capacity.free + dash.capacity.blocked, 2688);
  assert.equal(dash.pasillo.length, 1);
  assert.equal(dash.alerts.expired, 1);
  assert.equal(dash.alerts.soon, 2);
  const ctx = (await store.getReceptionContext());
  assert.equal(ctx.suggestion, "01A01");
  const harina = ctx.products.find((item) => item.code === "MP-0042");
  assert.ok(harina);
  const order = (await store.getDispatch(harina.id)).rows.map((row) => row.locationId);
  assert.deepEqual(order, ["03B01", "08A12", "02A01"]);
  console.log("reglas ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
