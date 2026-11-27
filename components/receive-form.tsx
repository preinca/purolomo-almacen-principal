"use client";

import { useActionState, useMemo, useState } from "react";
import { receiveLot } from "@/app/actions";
import { formatInt, formatKg, formatLocation } from "@/lib/format";
import { planReception, sameWeight, weightGapMessage } from "@/lib/pallets";
import type { Level, Product } from "@/lib/types";
import { DEPTH_COUNT, LEVELS, RACK_COUNT, locationId } from "@/lib/warehouse";

type ExceptionDraft = { key: number; count: string; units: string; kg: string };

function toNumber(raw: string) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ReceiveForm({
  products,
  suggestion,
  today,
  freeSlots,
}: {
  products: Product[];
  suggestion: string | null;
  today: string;
  freeSlots: number;
}) {
  const [state, action, pending] = useActionState(receiveLot, null);
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [totalKg, setTotalKg] = useState("");
  const [palletCount, setPalletCount] = useState("30");
  const [unitsPerPallet, setUnitsPerPallet] = useState("20");
  const [kgEach, setKgEach] = useState("25");
  const [exceptions, setExceptions] = useState<ExceptionDraft[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [receivedAt, setReceivedAt] = useState(today);
  const [expiresAt, setExpiresAt] = useState("");
  const [manual, setManual] = useState(false);
  const [rack, setRack] = useState("1");
  const [level, setLevel] = useState<Level>("A");
  const [depth, setDepth] = useState("1");
  const product = products.find((item) => item.id === productId);
  const unitName = product?.unit || "unidad";
  const plan = useMemo(
    () =>
      planReception({
        palletCount: toNumber(palletCount),
        unitsPerPallet: toNumber(unitsPerPallet),
        weightPerUnit: toNumber(kgEach),
        exceptions: exceptions.map((row) => ({
          count: toNumber(row.count),
          units: toNumber(row.units),
          weightPerUnit: toNumber(row.kg),
        })),
      }),
    [palletCount, unitsPerPallet, kgEach, exceptions],
  );
  const enteredKg = toNumber(totalKg);
  const aligned = plan.ok && enteredKg != null && enteredKg > 0 && sameWeight(plan.totalKg, enteredKg);
  const summaryError = !plan.ok
    ? plan.error
    : enteredKg == null
      ? "Indica los kilos totales del camión."
      : enteredKg <= 0
        ? "Los kilos totales tienen que ser mayores que cero."
        : aligned
          ? null
          : weightGapMessage(plan.totalKg, enteredKg);
  const palletTotal = plan.ok ? plan.pallets.length : 0;
  const inRacks = Math.min(palletTotal, freeSlots);
  const inAisle = palletTotal - inRacks;
  const full = suggestion == null;
  const manualCode = locationId(Number(rack), level, Number(depth));
  const expiredAlready = expiresAt !== "" && expiresAt < today;

  function addException() {
    setExceptions((current) => [...current, { key: nextKey, count: "", units: "", kg: kgEach }]);
    setNextKey((value) => value + 1);
  }

  return (
    <form action={action} className="panel grid gap-4" autoComplete="off">
      {state?.error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Producto
          <select className="field" name="productId" value={productId} onChange={(event) => setProductId(event.target.value)} required>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Documento de recepción
          <input className="field" name="documentRef" maxLength={80} placeholder="Factura, guía u orden" />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          Kilos totales
          <input className="field" name="totalKg" type="number" min="0.001" step="0.001" required value={totalKg} onChange={(event) => setTotalKg(event.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Fecha de recepción
          <input className="field" name="receivedAt" type="date" required max={today} value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Fecha de vencimiento
          <input className="field" name="expiresAt" type="date" required min={receivedAt} value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
        </label>
      </div>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Arreglo del lote</legend>
        <p className="text-sm leading-6 text-stone-700">Paletas, unidades en cada paleta y kilos de cada unidad. Con eso se calcula el peso de cada paleta.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Paletas
            <input className="field" name="palletCount" type="number" min={1} step={1} required value={palletCount} onChange={(event) => setPalletCount(event.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            {unitName} por paleta
            <input className="field" name="unitsPerPallet" type="number" min={1} step={1} required value={unitsPerPallet} onChange={(event) => setUnitsPerPallet(event.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Kg por {unitName}
            <input className="field" name="kgPerUnit" type="number" min="0.001" step="0.001" required value={kgEach} onChange={(event) => setKgEach(event.target.value)} />
          </label>
        </div>
      </fieldset>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Paletas con otro arreglo</legend>
        <p className="text-sm leading-6 text-stone-700">
          Estas paletas se descuentan del total. Por ejemplo, 2 paletas de 30 {unitName} × 25 kg cuando el resto va en 20 × 25.
        </p>
        {exceptions.length === 0 ? null : (
          <div className="mt-3 grid gap-3">
            {exceptions.map((row) => (
              <div key={row.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <label className="block text-sm font-medium">
                  Paletas
                  <input className="field" name="exCount" type="number" min={1} step={1} required value={row.count} onChange={(event) => setExceptions((current) => current.map((item) => (item.key === row.key ? { ...item, count: event.target.value } : item)))} />
                </label>
                <label className="block text-sm font-medium">
                  {unitName} por paleta
                  <input className="field" name="exUnits" type="number" min={1} step={1} required value={row.units} onChange={(event) => setExceptions((current) => current.map((item) => (item.key === row.key ? { ...item, units: event.target.value } : item)))} />
                </label>
                <label className="block text-sm font-medium">
                  Kg por {unitName}
                  <input className="field" name="exKg" type="number" min="0.001" step="0.001" required value={row.kg} onChange={(event) => setExceptions((current) => current.map((item) => (item.key === row.key ? { ...item, kg: event.target.value } : item)))} />
                </label>
                <button className="btn-quiet" type="button" onClick={() => setExceptions((current) => current.filter((item) => item.key !== row.key))}>
                  Quitar
                </button>
              </div>
            ))}
          </div>
        )}
        <button className="btn-quiet mt-3" type="button" onClick={addException}>
          {exceptions.length === 0 ? "Cambiar el arreglo de algunas paletas" : "Agregar otra variación"}
        </button>
      </fieldset>
      <div aria-live="polite" className="rounded-lg bg-paper px-4 py-3 text-sm leading-6">
        {plan.ok ? (
          <ul className="grid gap-1">
            {plan.lines.map((line, index) => (
              <li key={index}>
                {formatInt(line.count)} paletas de {formatInt(line.units)} {unitName} × {formatKg(line.weightPerUnit)}. Cada una pesa {formatKg(line.palletKg)}. Subtotal {formatKg(line.totalKg)}.
              </li>
            ))}
          </ul>
        ) : (
          <p>{plan.error}</p>
        )}
        <p className="mt-2 font-semibold tabular-nums">Total del arreglo: {plan.ok ? formatKg(plan.totalKg) : "—"}</p>
        {summaryError ? <p className="mt-1 text-red-900">{summaryError}</p> : <p className="mt-1">Los kilos totales coinciden con el arreglo. Se van a generar {formatInt(palletTotal)} etiquetas.</p>}
        {plan.ok && !aligned ? (
          <button className="btn-quiet mt-3" type="button" onClick={() => setTotalKg(String(plan.totalKg))}>
            Usar {formatKg(plan.totalKg)} como kilos totales
          </button>
        ) : null}
      </div>
      {expiredAlready ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">Este lote ya está vencido. Se puede registrar, y el despacho normal lo va a bloquear.</p>
      ) : null}
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Ubicación</legend>
        {full ? (
          <p className="text-sm leading-6">Los racks llegaron a su capacidad máxima. Las paletas se guardarán en el pasillo hasta que se libere una ubicación.</p>
        ) : (
          <>
            <p className="text-sm leading-6">
              La primera ubicación libre es <span className="font-mono font-semibold">{suggestion}</span>. {formatLocation(suggestion ?? "")}
            </p>
            {palletTotal > 0 && inAisle === 0 ? <p className="mt-2 text-sm leading-6">Se ocupan {formatInt(palletTotal)} ubicaciones libres, una por paleta.</p> : null}
            {palletTotal > 0 && inRacks > 0 && inAisle > 0 ? (
              <p className="mt-2 text-sm leading-6">
                {formatInt(inRacks)} paletas ocupan ubicaciones libres. {formatInt(inAisle)} quedan en el pasillo hasta que se libere espacio.
              </p>
            ) : null}
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={manual} onChange={(event) => setManual(event.target.checked)} />
              Elegir la ubicación de la primera paleta
            </label>
            {manual ? (
              <div className="mt-3 grid grid-cols-3 gap-2">
                <label className="text-sm font-medium">
                  Rack
                  <select className="field" name="rack" value={rack} onChange={(event) => setRack(event.target.value)}>
                    {Array.from({ length: RACK_COUNT }, (_, index) => {
                      const value = String(index + 1);
                      return (
                        <option key={value} value={value}>
                          {value.padStart(2, "0")}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Nivel
                  <select className="field" name="level" value={level} onChange={(event) => setLevel(event.target.value as Level)}>
                    {LEVELS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                        {item === "A" ? " · piso" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Profundidad
                  <select className="field" name="depth" value={depth} onChange={(event) => setDepth(event.target.value)}>
                    {Array.from({ length: DEPTH_COUNT }, (_, index) => {
                      const value = String(index + 1);
                      return (
                        <option key={value} value={value}>
                          {value.padStart(2, "0")}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <p className="col-span-3 text-sm">
                  La primera paleta va a <span className="font-mono font-semibold">{manualCode}</span>. El resto sigue por las ubicaciones libres.
                </p>
              </div>
            ) : null}
          </>
        )}
      </fieldset>
      <input type="hidden" name="mode" value={full ? "pasillo" : manual ? "manual" : "auto"} />
      <div>
        <button className="btn" type="submit" disabled={pending || summaryError != null}>
          {pending ? "Guardando…" : palletTotal > 1 ? `Registrar entrada y generar ${formatInt(palletTotal)} etiquetas` : "Registrar entrada"}
        </button>
      </div>
    </form>
  );
}
