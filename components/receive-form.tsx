"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { receiveLot, type ActionState } from "@/app/actions";
import { RecepcionVarias } from "@/components/recepcion-varias";
import { AllergenMark } from "@/components/allergen-mark";
import { LocationPicker } from "@/components/location-picker";
import { ProductoCampo } from "@/components/producto-campo";
import { ProveedorCampo } from "@/components/proveedor-campo";
import { formatInt, formatLocation, formatQty, placementNotice } from "@/lib/format";
import { esPasillo, parsePasillo } from "@/lib/warehouse";
import { planReception, sameWeight, weightGapMessage } from "@/lib/pallets";
import type { BorradorRecepcion } from "@/lib/recepcion-edicion";
import type { Product } from "@/lib/types";

const DRAFT_KEY = "purolomo.recepcion.borrador";

type ReceptionDraft = BorradorRecepcion;

function clip(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function firstProduct(products: Product[]) {
  return products.find((item) => !item.packaging)?.id ?? products[0]?.id ?? "";
}

function freshDraft(products: Product[], today: string): ReceptionDraft {
  return {
    v: 1,
    productId: firstProduct(products),
    supplierId: "",
    totalKg: "",
    palletCount: "30",
    unitsPerPallet: "20",
    kgEach: "25",
    exceptions: [],
    nextKey: 1,
    lotId: "",
    receivedAt: today,
    expiresAt: "",
    sinVencimiento: false,
    locations: [],
    riderLocation: "",
  };
}

function draftFrom(raw: unknown, products: Product[], today: string): ReceptionDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (data.v !== 1) return null;
  const productId = typeof data.productId === "string" && products.some((item) => item.id === data.productId) ? data.productId : firstProduct(products);
  const exceptions = Array.isArray(data.exceptions)
    ? data.exceptions.flatMap((row, index) => {
        if (!row || typeof row !== "object") return [];
        const item = row as Record<string, unknown>;
        const key = typeof item.key === "number" && Number.isFinite(item.key) ? item.key : index + 1;
        return [{ key, count: clip(item.count, 12), units: clip(item.units, 12), kg: clip(item.kg, 16) }];
      })
    : [];
  const receivedAt = /^\d{4}-\d{2}-\d{2}$/.test(clip(data.receivedAt, 10)) ? clip(data.receivedAt, 10) : today;
  const expiresRaw = clip(data.expiresAt, 10);
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) ? expiresRaw : "";
  const sinVencimiento = data.sinVencimiento === true || expiresRaw.toUpperCase() === "N/A";
  const locations = Array.isArray(data.locations)
    ? data.locations.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 16).map((id) => id.toUpperCase())
    : [];
  const riderLocation = /^(\d{2}[ABCD]\d{2})$/.test(clip(data.riderLocation, 16).toUpperCase()) ? clip(data.riderLocation, 16).toUpperCase() : "";
  const nextFromRows = exceptions.reduce((max, row) => Math.max(max, row.key), 0) + 1;
  const storedKey = typeof data.nextKey === "number" && Number.isFinite(data.nextKey) ? data.nextKey : nextFromRows;
  return {
    v: 1,
    productId,
    supplierId: clip(data.supplierId, 40),
    totalKg: clip(data.totalKg, 16),
    palletCount: clip(data.palletCount, 8),
    unitsPerPallet: clip(data.unitsPerPallet, 12),
    kgEach: clip(data.kgEach, 16),
    exceptions,
    nextKey: Math.max(storedKey, nextFromRows),
    lotId: clip(data.lotId, 40).toUpperCase(),
    receivedAt: receivedAt > today ? today : receivedAt,
    expiresAt,
    sinVencimiento,
    locations,
    riderLocation,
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

function toNumber(raw: string) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ReceiveForm({
  products,
  suppliers,
  today,
  freeSlots,
  unavailable,
  occupied,
  edition,
}: {
  products: Product[];
  suppliers: { id: string; name: string }[];
  today: string;
  freeSlots: number;
  unavailable: string[];
  occupied: string[];
  edition?: { lotId: string; draft: ReceptionDraft };
}) {
  const [hydrated, setHydrated] = useState(Boolean(edition));
  const [draft, setDraft] = useState<ReceptionDraft | null>(edition?.draft ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [placementNote, setPlacementNote] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [modo, setModo] = useState<"empaque" | "materias" | null>(null);
  const router = useRouter();
  const [state, action, pending] = useActionState(receiveLot, null);
  const registeredLot = state && "saved" in state && state.lotId ? state.lotId : "";
  useEffect(() => {
    if (!registeredLot) return;
    if (!edition) writeDraft(null);
    setDraft(null);
    router.push(`/inventario/${registeredLot}?ok=${edition ? "editada" : "entrada"}`);
  }, [registeredLot, router, edition]);
  useEffect(() => {
    if (edition) return;
    setDraft(readDraft(products, today));
    setHydrated(true);
  }, [products, today, edition]);
  useEffect(() => {
    if (edition || !hydrated) return;
    writeDraft(draft);
  }, [hydrated, draft, edition]);
  useEffect(() => {
    if (!confirmCancel) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setConfirmCancel(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmCancel]);
  const productId = draft?.productId ?? firstProduct(products);
  const supplierId = suppliers.some((item) => item.id === draft?.supplierId) ? (draft?.supplierId ?? "") : "";
  const totalKg = draft?.totalKg ?? "";
  const palletCount = draft?.palletCount ?? "";
  const unitsPerPallet = draft?.unitsPerPallet ?? "";
  const kgEach = draft?.kgEach ?? "";
  const exceptions = draft?.exceptions ?? [];
  const nextKey = draft?.nextKey ?? 1;
  const lotId = draft?.lotId ?? "";
  const receivedAt = draft?.receivedAt ?? today;
  const expiresAt = draft?.expiresAt ?? "";
  const locations = draft?.locations ?? [];
  const riderLocation = draft?.riderLocation ?? "";
  function update(partial: Partial<ReceptionDraft>) {
    setDraft((current) => (current ? { ...current, ...partial } : current));
    if (!Object.prototype.hasOwnProperty.call(partial, "locations") && !Object.prototype.hasOwnProperty.call(partial, "riderLocation")) setPlacementNote(null);
  }
  const product = products.find((item) => item.id === productId);
  const sinVence = product?.packaging === true && draft?.sinVencimiento === true;
  const unitName = product?.unit || "unidad";
  const measure = product?.measure ?? "kg";
  const qty = (value: number) => formatQty(value, measure);
  const totalCantidad =
    measure === "m" ? "metros totales" : measure === "u" ? "unidades totales" : "kilos totales";
  const porUnidad =
    measure === "m" ? `Mts por ${unitName}` : measure === "u" ? `Und por ${unitName}` : `Kg por ${unitName}`;
  const plan = useMemo(
    () =>
      planReception({
        palletCount: toNumber(palletCount),
        unitsPerPallet: toNumber(unitsPerPallet),
        weightPerUnit: toNumber(kgEach),
        packaging: product?.packaging === true,
        measure,
        exceptions: exceptions.map((row) => ({
          count: toNumber(row.count),
          units: toNumber(row.units),
          weightPerUnit: toNumber(row.kg),
        })),
      }),
    [palletCount, unitsPerPallet, kgEach, exceptions, product?.packaging, measure],
  );
  const enteredKg = toNumber(totalKg);
  const aligned = plan.ok && enteredKg != null && enteredKg > 0 && sameWeight(plan.totalKg, enteredKg);
  const summaryError = !plan.ok
    ? plan.error
    : enteredKg == null
      ? measure === "m"
        ? "Indica los metros totales del camión."
        : measure === "u"
          ? "Indica las unidades totales del camión."
          : "Indica los kilos totales del camión."
      : enteredKg <= 0
        ? measure === "m"
          ? "Los metros totales tienen que ser mayores que cero."
          : measure === "u"
            ? "Las unidades totales tienen que ser mayores que cero."
            : "Los kilos totales tienen que ser mayores que cero."
        : aligned
          ? null
          : weightGapMessage(plan.totalKg, enteredKg, measure);
  const palletTotal = plan.ok ? plan.pallets.length : 0;
  const full = freeSlots === 0;
  const slotsNeeded = full ? 0 : Math.min(palletTotal, freeSlots);
  const enPasillo = locations.length > 0 && locations.every((id) => {
    const numero = parsePasillo(id);
    return numero != null && numero > 0;
  });
  const chosen = enPasillo ? locations.slice(0, palletTotal) : locations.slice(0, slotsNeeded);
  const placed = enPasillo ? chosen : full ? [] : chosen;
  const rider = plan.ok ? plan.rider : null;
  const shareOptions = rider
    ? [
        ...placed.filter((id) => !esPasillo(id)).map((id) => ({ id, group: "Esta recepción" })),
        ...occupied.filter((id) => !placed.includes(id)).map((id) => ({ id, group: "Ya ocupado" })),
      ]
    : [];
  const riderReady = !rider || shareOptions.some((option) => option.id === riderLocation);
  const locationsReady = palletTotal > 0 && placed.length === palletTotal && riderReady;
  const labelCount = palletTotal + (rider ? 1 : 0);
  const expiredAlready = !sinVence && expiresAt !== "" && expiresAt < today;

  function addException() {
    update({ exceptions: [...exceptions, { key: nextKey, count: "", units: "", kg: kgEach }], nextKey: nextKey + 1 });
  }

  if (!edition && modo) {
    return (
      <RecepcionVarias
        modo={modo}
        products={products}
        suppliers={suppliers}
        today={today}
        unavailable={unavailable}
        onCancel={() => setModo(null)}
      />
    );
  }

  if (registeredLot) {
    return (
      <div className="panel">
        <p role="status" className="max-w-xl text-sm leading-6">
          {edition
            ? "Recepción actualizada. Abriendo el lote para imprimir de nuevo las planillas."
            : "Entrada registrada. Abriendo la recepción para imprimir las planillas, una hoja por paleta."}
        </p>
        <Link className="btn mt-4" href={`/inventario/${registeredLot}?ok=entrada`}>
          Imprimir planillas
        </Link>
      </div>
    );
  }

  if (!hydrated || draft == null) {
    return (
      <div className="panel">
        {hydrated ? (
          <>
            <p className="max-w-xl text-sm leading-6">
              Empieza la recepción de materia prima. Lo que escribas se guarda en este equipo y sigue aquí si sales de la pestaña o se cierra el navegador.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn" type="button" onClick={() => setDraft(freshDraft(products, today))}>
                Iniciar recepción de un lote
              </button>
              <button className="btn-quiet" type="button" onClick={() => setModo("empaque")}>
                Empaque: una paleta, varias etiquetas
              </button>
              <button className="btn-quiet" type="button" onClick={() => setModo("materias")}>
                Varias materias primas
              </button>
            </div>
          </>
        ) : (
          <p className="text-sm text-stone-600">Cargando la recepción…</p>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="panel grid gap-4" autoComplete="off">
      {edition ? <input type="hidden" name="reemplaza" value={edition.lotId} /> : null}
      {!edition ? (
        <div className="flex flex-wrap gap-2">
          <button className="btn-quiet" type="button" onClick={() => setModo("empaque")}>
            Empaque: una paleta, varias etiquetas
          </button>
          <button className="btn-quiet" type="button" onClick={() => setModo("materias")}>
            Varias materias primas
          </button>
        </div>
      ) : null}
      {state && "error" in state ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <ProductoCampo
          products={products}
          value={productId}
          onChange={(id) => {
            const next = products.find((item) => item.id === id);
            update({ productId: id, ...(next?.packaging ? {} : { sinVencimiento: false }) });
          }}
        />
        {product?.packaging ? (
          <p className="rounded-md border border-line bg-paper px-3 py-2 text-sm leading-6 md:col-span-2">
            {measure === "m"
              ? "Cinta de embalar. Cada rollo se registra en metros. Si el sobrante no alcanza para una paleta, pon 0 en la variación. Ese sobrante se guarda encima de una paleta y comparte su casillero. Esa ubicación se elige a mano."
              : measure === "u"
                ? "Material de empaque que se cuenta en unidades. Si el sobrante no alcanza para una paleta, pon 0 en la variación. Ese sobrante se guarda encima de una paleta y comparte su casillero. Esa ubicación se elige a mano."
                : "Material de empaque. Si el sobrante no alcanza para una paleta, pon 0 en la variación. Ese sobrante se guarda encima de una paleta y comparte su casillero. Esa ubicación se elige a mano."}
          </p>
        ) : null}
        {product?.allergen ? (
          <p className="rounded-md border border-[#9f0a14] bg-[#fde8ea] px-3 py-2 text-sm text-[#9f0a14] md:col-span-2">
            <AllergenMark /> Esta materia prima es alérgeno. La recepción quedará identificada.
          </p>
        ) : null}
        <ProveedorCampo suppliers={suppliers} value={supplierId} onChange={(id) => update({ supplierId: id })} />
        <label className="block text-sm font-medium md:col-span-2">
          Número de lote
          <input
            className="field font-mono uppercase"
            name="lotId"
            required
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
            placeholder="Ej. LT-2026-042"
            value={lotId}
            onChange={(event) => update({ lotId: event.target.value.toUpperCase() })}
          />
        </label>
        <label className="block text-sm font-medium md:col-span-2">
          {measure === "m" ? "Metros totales" : measure === "u" ? "Unidades totales" : "Kilos totales"}
          <input className="field" name="totalKg" type="number" min="0.001" step="0.001" required value={totalKg} onChange={(event) => update({ totalKg: event.target.value })} />
        </label>
        <label className="block text-sm font-medium">
          Fecha de recepción
          <input className="field" name="receivedAt" type="date" required max={today} value={receivedAt} onChange={(event) => update({ receivedAt: event.target.value })} />
        </label>
        <div className="block text-sm font-medium">
          <label>
            Fecha de vencimiento
            <input
              className="field disabled:bg-paper"
              name={sinVence ? undefined : "expiresAt"}
              type="date"
              required={!sinVence}
              disabled={sinVence}
              min={receivedAt}
              value={expiresAt}
              onChange={(event) => update({ expiresAt: event.target.value })}
            />
          </label>
          {product?.packaging ? (
            <label className="mt-2 flex items-start gap-2 font-normal text-stone-700">
              <input
                className="mt-1"
                type="checkbox"
                checked={sinVence}
                onChange={(event) => update({ sinVencimiento: event.target.checked })}
              />
              La fecha de vencimiento no aplica
            </label>
          ) : null}
          {sinVence ? <input type="hidden" name="expiresAt" value="N/A" /> : null}
        </div>
      </div>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Arreglo del lote</legend>
        <p className="text-sm leading-6 text-stone-700">
          {measure === "m"
            ? "Paletas, rollos en cada paleta y metros de cada rollo. Con eso se calcula cuántos metros lleva cada paleta."
            : measure === "u"
              ? "Paletas, bultos en cada paleta y unidades de cada bulto. Con eso se calcula cuántas unidades lleva cada paleta."
              : "Paletas, unidades en cada paleta y kilos de cada unidad. Con eso se calcula el peso de cada paleta."}
        </p>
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
            {porUnidad}
            <input className="field" name="kgPerUnit" type="number" min="0.001" step="0.001" required value={kgEach} onChange={(event) => update({ kgEach: event.target.value })} />
          </label>
        </div>
      </fieldset>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Paletas con otro arreglo</legend>
        <p className="text-sm leading-6 text-stone-700">
          Estas paletas se descuentan del total. Por ejemplo, 2 paletas de 30 {unitName} × {measure === "m" ? "50 mts" : measure === "u" ? "50 und" : "25 kg"} cuando el resto va en 20 × {measure === "m" ? "50" : measure === "u" ? "50" : "25"}.
          {product?.packaging ? " En material de empaque puedes poner 0 paletas: ese sobrante no ocupa un casillero propio." : ""}
        </p>
        {exceptions.length === 0 ? null : (
          <div className="mt-3 grid gap-3">
            {exceptions.map((row) => (
              <div key={row.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <label className="block text-sm font-medium">
                  Paletas
                  <input className="field" name="exCount" type="number" min={product?.packaging ? 0 : 1} step={1} required value={row.count} onChange={(event) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, count: event.target.value } : item)) })} />
                </label>
                <label className="block text-sm font-medium">
                  {row.count === "0" ? `Unidades del sobrante` : `${unitName} por paleta`}
                  <input className="field" name="exUnits" type="number" min={1} step={1} required value={row.units} onChange={(event) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, units: event.target.value } : item)) })} />
                </label>
                <label className="block text-sm font-medium">
                  {porUnidad}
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
                {line.shared
                  ? measure === "m"
                    ? `Sobrante sin paleta: ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Mide ${qty(line.totalKg)} y comparte el casillero de una paleta.`
                    : measure === "u"
                      ? `Sobrante sin paleta: ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Suma ${qty(line.totalKg)} unidades y comparte el casillero de una paleta.`
                      : `Sobrante sin paleta: ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Pesa ${qty(line.totalKg)} y comparte el casillero de una paleta.`
                  : measure === "m"
                    ? `${formatInt(line.count)} paletas de ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Cada una mide ${qty(line.palletKg)}. Subtotal ${qty(line.totalKg)}.`
                    : measure === "u"
                      ? `${formatInt(line.count)} paletas de ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Cada una suma ${qty(line.palletKg)} unidades. Subtotal ${qty(line.totalKg)}.`
                      : `${formatInt(line.count)} paletas de ${formatInt(line.units)} ${unitName} × ${qty(line.weightPerUnit)}. Cada una pesa ${qty(line.palletKg)}. Subtotal ${qty(line.totalKg)}.`}
              </li>
            ))}
          </ul>
        ) : (
          <p>{plan.error}</p>
        )}
        <p className="mt-2 font-semibold tabular-nums">Total del arreglo: {plan.ok ? qty(plan.totalKg) : "—"}</p>
        {summaryError ? (
          <p className="mt-1 text-red-900">{summaryError}</p>
        ) : (
          <p className="mt-1">
            {measure === "m"
              ? "Los metros totales coinciden con el arreglo."
              : measure === "u"
                ? "Las unidades totales coinciden con el arreglo."
                : "Los kilos totales coinciden con el arreglo."}{" "}
            Se van a generar {formatInt(labelCount)} etiquetas.
          </p>
        )}
        {plan.ok && !aligned ? (
          <button className="btn-quiet mt-3" type="button" onClick={() => update({ totalKg: String(plan.totalKg) })}>
            Usar {qty(plan.totalKg)} como {totalCantidad}
          </button>
        ) : null}
      </div>
      {expiredAlready ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">Este lote ya está vencido. Se puede registrar, y el despacho normal lo va a bloquear.</p>
      ) : null}
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Ubicación</legend>
        {full ? (
          <p className="text-sm leading-6">Los racks llegaron a su capacidad máxima. Elige un pasillo para guardar las paletas de forma temporal.</p>
        ) : (
          <p className="text-sm leading-6">
            Elige un rack y después cada casillero libre, uno por paleta. Si prefieres dejarlas temporalmente, abre la elección y usa Pasillo.
          </p>
        )}
        <button className="btn-quiet mt-3" type="button" disabled={palletTotal === 0} onClick={() => setPickerOpen(true)}>
          {chosen.length > 0 ? "Cambiar ubicación" : "Elegir ubicación"}
        </button>
        {placementNote ? (
          <p role="status" className="mt-3 rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm leading-6 text-[#143d2c]">
            {placementNote}
          </p>
        ) : null}
        {chosen.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {placed.map((id, index) => (
              <li key={`${id}-${index}`} className="rounded-md bg-paper px-2 py-1 font-mono text-xs">
                P{index + 1} · {esPasillo(id) ? formatLocation(id) : id}
              </li>
            ))}
          </ul>
        ) : null}
        {!enPasillo && palletTotal > 0 && placed.length !== palletTotal ? (
          <p className="mt-2 text-sm text-red-900">
            {full || freeSlots <= placed.length
              ? "Ya no quedan casilleros libres. Elige un pasillo para toda la recepción."
              : palletTotal - placed.length === 1
                ? "Falta elegir 1 casillero."
                : `Faltan ${formatInt(palletTotal - placed.length)} casilleros por elegir.`}
          </p>
        ) : null}
        {enPasillo && placed.length !== palletTotal ? (
          <p className="mt-2 text-sm text-red-900">Cambió la cantidad de paletas. Vuelve a elegir el pasillo.</p>
        ) : null}
        {enPasillo && placed.length === palletTotal ? (
          <p className="mt-2 text-sm leading-6">Las ubicaciones en Pasillo son temporales, recuerde reacomodarlas en un casillero.</p>
        ) : null}
        {rider ? (
          <div className="mt-4 grid gap-2 border-t border-line pt-4">
            <label className="block text-sm font-medium">
              Casillero del sobrante
              <select className="field" name="riderLocation" required value={riderLocation} onChange={(event) => update({ riderLocation: event.target.value })}>
                <option value="">Elige a mano la paleta sobre la que se guarda</option>
                {["Esta recepción", "Ya ocupado"].map((group) => {
                  const options = shareOptions.filter((option) => option.group === group);
                  if (options.length === 0) return null;
                  return (
                    <optgroup key={group} label={group}>
                      {options.map((option) => (
                        <option key={`${group}-${option.id}`} value={option.id}>
                          {option.id}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </label>
            <p className="text-sm leading-6">El orden automático no coloca este sobrante. Comparte el casillero de una paleta normal y hay que indicarlo aquí.</p>
            {riderLocation === "" ? <p className="text-sm text-red-900">Falta elegir el casillero que comparte el sobrante.</p> : null}
          </div>
        ) : null}
      </fieldset>
      <LocationPicker
        open={pickerOpen}
        palletTotal={palletTotal}
        unavailable={unavailable}
        value={chosen}
        notice={placementNote}
        onChange={(next) => {
          setPlacementNote(null);
          update({ locations: next });
        }}
        onFill={(next) => {
          update({ locations: next });
          const note = placementNotice(next, Math.max(0, palletTotal - next.length));
          setPlacementNote(rider ? `${note} El sobrante queda fuera de este orden: elige su casillero a mano.` : note);
        }}
        onClose={() => setPickerOpen(false)}
      />
      <input type="hidden" name="mode" value="slots" />
      {placed.map((id, index) => (
        <input key={`${id}-${index}`} type="hidden" name="locationId" value={id} />
      ))}
      {edition ? (
        <p className="text-sm leading-6 text-stone-600">Al guardar se reemplazan las paletas de este lote y las planillas salen con estos datos la próxima vez que las imprimas.</p>
      ) : (
        <p className="text-sm leading-6 text-stone-600">Esta recepción queda guardada en este equipo. Sale de la pantalla y, al volver, sigue como la dejaste.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="submit" disabled={pending || summaryError != null || !locationsReady || lotId.trim() === "" || supplierId === "" || productId === ""}>
          {pending
            ? "Guardando…"
            : edition
              ? "Guardar cambios"
              : labelCount > 1
                ? `Registrar entrada y generar ${formatInt(labelCount)} etiquetas`
                : "Registrar entrada"}
        </button>
        {edition ? (
          <Link className="btn-quiet" href={`/inventario/${encodeURIComponent(edition.lotId)}`}>
            Volver al lote
          </Link>
        ) : (
          <button className="btn-danger" type="button" disabled={pending} onClick={() => setConfirmCancel(true)}>
            Cancelar Recepción
          </button>
        )}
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
                  setPlacementNote(null);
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
