"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { receiveLot, type ActionState } from "@/app/actions";
import { LocationPicker } from "@/components/location-picker";
import { formatInt, formatKg } from "@/lib/format";
import { planReception, sameWeight, weightGapMessage } from "@/lib/pallets";
import type { Product } from "@/lib/types";

const DRAFT_KEY = "purolomo.recepcion.borrador";

type ExceptionDraft = { key: number; count: string; units: string; kg: string };

type ReceptionDraft = {
  v: 1;
  productId: string;
  documentRef: string;
  totalKg: string;
  palletCount: string;
  unitsPerPallet: string;
  kgEach: string;
  exceptions: ExceptionDraft[];
  nextKey: number;
  receivedAt: string;
  expiresAt: string;
  locations: string[];
};

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function freshDraft(products: Product[], today: string): ReceptionDraft {
  return {
    v: 1,
    productId: products[0]?.id ?? "",
    documentRef: "",
    totalKg: "",
    palletCount: "30",
    unitsPerPallet: "20",
    kgEach: "25",
    exceptions: [],
    nextKey: 1,
    receivedAt: today,
    expiresAt: "",
    locations: [],
  };
}

function draftFrom(raw: unknown, products: Product[], today: string): ReceptionDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1) return null;
  const productId = typeof data.productId === "string" && products.some((item) => item.id === data.productId) ? data.productId : products[0]?.id ?? "";
  const exceptions = Array.isArray(data.exceptions)
    ? data.exceptions.flatMap((row, index) => {
        if (!row || typeof row !== "object") return [];
        const item = row as Record<string, unknown>;
        const key = typeof item.key === "number" && Number.isFinite(item.key) ? item.key : index + 1;
        return [{ key, count: clip(item.count, 12), units: clip(item.units, 12), kg: clip(item.kg, 16) }];
      })
    : [];
  const receivedAt = /^\d{4}-\d{2}-\d{2}$/.test(clip(data.receivedAt, 10)) ? clip(data.receivedAt, 10) : today;
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(clip(data.expiresAt, 10)) ? clip(data.expiresAt, 10) : "";
  const locations = Array.isArray(data.locations)
    ? data.locations.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 16).map((id) => id.toUpperCase())
    : [];
  const nextFromRows = exceptions.reduce((max, row) => Math.max(max, row.key), 0) + 1;
  const storedKey = typeof data.nextKey === "number" && Number.isFinite(data.nextKey) ? data.nextKey : nextFromRows;
  return {
    v: 1,
    productId,
    documentRef: clip(data.documentRef, 80),
    totalKg: clip(data.totalKg, 16),
    palletCount: clip(data.palletCount, 8),
    unitsPerPallet: clip(data.unitsPerPallet, 12),
    kgEach: clip(data.kgEach, 16),
    exceptions,
    nextKey: Math.max(storedKey, nextFromRows),
    receivedAt: receivedAt > today ? today : receivedAt,
    expiresAt,
    locations,
  };
}

function readDraft(products: Product[], today: string) {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return draftFrom(JSON.parse(raw) as unknown, products, today);
  } catch {
    return null;
  }
}

function writeDraft(draft: ReceptionDraft | null) {
  try {
    if (!draft) window.localStorage.removeItem(DRAFT_KEY);
    else window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    return;
  }
}

function redirecting(error: unknown) {
  return typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string" && error.digest.startsWith("NEXT_REDIRECT");
}

function toNumber(raw: string) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ReceiveForm({
  products,
  today,
  freeSlots,
  unavailable,
}: {
  products: Product[];
  today: string;
  freeSlots: number;
  unavailable: string[];
}) {
  const [hydrated, setHydrated] = useState(false);
  const [draft, setDraft] = useState<ReceptionDraft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [state, action, pending] = useActionState(async (previous: ActionState, formData: FormData) => {
    try {
      return await receiveLot(previous, formData);
    } catch (error) {
      if (redirecting(error)) {
        writeDraft(null);
        setDraft(null);
      }
      throw error;
    }
  }, null);
  useEffect(() => {
    setDraft(readDraft(products, today));
    setHydrated(true);
  }, [products, today]);
  useEffect(() => {
    if (!hydrated) return;
    writeDraft(draft);
  }, [hydrated, draft]);
  useEffect(() => {
    if (!confirmCancel) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setConfirmCancel(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmCancel]);
  const productId = draft?.productId ?? products[0]?.id ?? "";
  const documentRef = draft?.documentRef ?? "";
  const totalKg = draft?.totalKg ?? "";
  const palletCount = draft?.palletCount ?? "";
  const unitsPerPallet = draft?.unitsPerPallet ?? "";
  const kgEach = draft?.kgEach ?? "";
  const exceptions = draft?.exceptions ?? [];
  const nextKey = draft?.nextKey ?? 1;
  const receivedAt = draft?.receivedAt ?? today;
  const expiresAt = draft?.expiresAt ?? "";
  const locations = draft?.locations ?? [];
  function update(partial: Partial<ReceptionDraft>) {
    setDraft((current) => (current ? { ...current, ...partial } : current));
  }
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
  const full = freeSlots === 0;
  const slotsNeeded = full ? 0 : Math.min(palletTotal, freeSlots);
  const chosen = locations.slice(0, slotsNeeded);
  const aisleCount = full ? palletTotal : Math.max(0, palletTotal - freeSlots);
  const placed = full ? [] : aisleCount > 0 && chosen.length === freeSlots ? [...chosen, ...Array.from({ length: aisleCount }, () => "PASILLO")] : chosen;
  const locationsReady = full ? palletTotal > 0 : palletTotal > 0 && placed.length === palletTotal;
  const expiredAlready = expiresAt !== "" && expiresAt < today;

  function addException() {
    update({ exceptions: [...exceptions, { key: nextKey, count: "", units: "", kg: kgEach }], nextKey: nextKey + 1 });
  }

  if (!hydrated || draft == null) {
    return (
      <div className="panel">
        {hydrated ? (
          <>
            <p className="max-w-xl text-sm leading-6">
              Empieza la recepción de materia prima. Lo que escribas se guarda en este equipo y sigue aquí si sales de la pestaña o se cierra el navegador.
            </p>
            <button className="btn mt-4" type="button" onClick={() => setDraft(freshDraft(products, today))}>
              Iniciar Recepción
            </button>
          </>
        ) : (
          <p className="text-sm text-stone-600">Cargando la recepción…</p>
        )}
      </div>
    );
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
          <select className="field" name="productId" value={productId} onChange={(event) => update({ productId: event.target.value })} required>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Documento de recepción
          <input className="field" name="documentRef" maxLength={80} placeholder="Factura, guía u orden" value={documentRef} onChange={(event) => update({ documentRef: event.target.value })} />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          Kilos totales
          <input className="field" name="totalKg" type="number" min="0.001" step="0.001" required value={totalKg} onChange={(event) => update({ totalKg: event.target.value })} />
        </label>
        <label className="block text-sm font-medium">
          Fecha de recepción
          <input className="field" name="receivedAt" type="date" required max={today} value={receivedAt} onChange={(event) => update({ receivedAt: event.target.value })} />
        </label>
        <label className="block text-sm font-medium">
          Fecha de vencimiento
          <input className="field" name="expiresAt" type="date" required min={receivedAt} value={expiresAt} onChange={(event) => update({ expiresAt: event.target.value })} />
        </label>
      </div>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Arreglo del lote</legend>
        <p className="text-sm leading-6 text-stone-700">Paletas, unidades en cada paleta y kilos de cada unidad. Con eso se calcula el peso de cada paleta.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Paletas
            <input className="field" name="palletCount" type="number" min={1} step={1} required value={palletCount} onChange={(event) => update({ palletCount: event.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            {unitName} por paleta
            <input className="field" name="unitsPerPallet" type="number" min={1} step={1} required value={unitsPerPallet} onChange={(event) => update({ unitsPerPallet: event.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            Kg por {unitName}
            <input className="field" name="kgPerUnit" type="number" min="0.001" step="0.001" required value={kgEach} onChange={(event) => update({ kgEach: event.target.value })} />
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
                  <input className="field" name="exCount" type="number" min={1} step={1} required value={row.count} onChange={(event) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, count: event.target.value } : item)) })} />
                </label>
                <label className="block text-sm font-medium">
                  {unitName} por paleta
                  <input className="field" name="exUnits" type="number" min={1} step={1} required value={row.units} onChange={(event) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, units: event.target.value } : item)) })} />
                </label>
                <label className="block text-sm font-medium">
                  Kg por {unitName}
                  <input className="field" name="exKg" type="number" min="0.001" step="0.001" required value={row.kg} onChange={(event) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, kg: event.target.value } : item)) })} />
                </label>
                <button className="btn-quiet" type="button" onClick={() => update({ exceptions: exceptions.filter((item) => item.key !== row.key) })}>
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
          <button className="btn-quiet mt-3" type="button" onClick={() => update({ totalKg: String(plan.totalKg) })}>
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
              Elige un rack y después cada casillero libre, uno por paleta. Si el rack se llena, puedes volver y continuar en otro.
            </p>
            <button className="btn-quiet mt-3" type="button" disabled={palletTotal === 0} onClick={() => setPickerOpen(true)}>
              {chosen.length > 0 ? "Cambiar ubicación" : "Elegir ubicación"}
            </button>
            {chosen.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {placed.map((id, index) => (
                  <li key={`${id}-${index}`} className="rounded-md bg-paper px-2 py-1 font-mono text-xs">
                    P{index + 1} · {id === "PASILLO" ? "Pasillo" : id}
                  </li>
                ))}
              </ul>
            ) : null}
            {palletTotal > 0 && !locationsReady ? (
              <p className="mt-2 text-sm text-red-900">
                {slotsNeeded - chosen.length === 1 ? "Falta elegir 1 casillero." : `Faltan ${formatInt(slotsNeeded - chosen.length)} casilleros por elegir.`}
              </p>
            ) : null}
            {aisleCount > 0 && chosen.length === freeSlots ? (
              <p className="mt-2 text-sm leading-6">{formatInt(aisleCount)} paletas quedan en el pasillo porque ya no hay casilleros libres.</p>
            ) : null}
          </>
        )}
      </fieldset>
      <LocationPicker
        open={pickerOpen}
        palletTotal={slotsNeeded}
        unavailable={unavailable}
        value={chosen}
        onChange={(next) => update({ locations: next })}
        onClose={() => setPickerOpen(false)}
      />
      <input type="hidden" name="mode" value={full ? "pasillo" : "slots"} />
      {placed.map((id, index) => (
        <input key={`${id}-${index}`} type="hidden" name="locationId" value={id} />
      ))}
      <p className="text-sm leading-6 text-stone-600">Esta recepción queda guardada en este equipo. Sale de la pantalla y, al volver, sigue como la dejaste.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="submit" disabled={pending || summaryError != null || !locationsReady}>
          {pending ? "Guardando…" : palletTotal > 1 ? `Registrar entrada y generar ${formatInt(palletTotal)} etiquetas` : "Registrar entrada"}
        </button>
        <button className="btn-danger" type="button" disabled={pending} onClick={() => setConfirmCancel(true)}>
          Cancelar Recepción
        </button>
      </div>
      {confirmCancel ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071422]/60 p-4" onClick={() => setConfirmCancel(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="cancelar-recepcion-titulo" aria-describedby="cancelar-recepcion-texto" className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="cancelar-recepcion-titulo" className="text-lg font-semibold">
              Cancelar recepción
            </h2>
            <p id="cancelar-recepcion-texto" className="mt-2 text-sm leading-6">
              Se borra lo que llevas escrito en esta recepción. Es la única forma de descartarla.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-quiet" type="button" onClick={() => setConfirmCancel(false)}>
                Volver
              </button>
              <button
                className="btn-danger"
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setConfirmCancel(false);
                  setDraft(null);
                }}
              >
                Sí, cancelar recepción
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}
