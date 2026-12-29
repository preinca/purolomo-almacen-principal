"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState } from "react";
import { receiveLot, recibirConMateriales } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { BotonPlanilla } from "@/components/boton-planilla";
import { LocationPicker } from "@/components/location-picker";
import { ProductoCampo } from "@/components/producto-campo";
import { ProveedorCampo } from "@/components/proveedor-campo";
import { cifrasPaleta, formatInt, formatLocation, formatQty, placementNotice } from "@/lib/format";
import { PASILLO_COUNT, avisoUbicacionParcial, esPasillo, parsePasillo, pasilloId, ubicacionParcialInvalida } from "@/lib/warehouse";
import { inicioArregloParcial, planReception, sameWeight, weightGapMessage } from "@/lib/pallets";
import type { ArregloBorrador, BorradorRecepcion, MaterialRecepcion } from "@/lib/recepcion-edicion";
import type { Measure, Product } from "@/lib/types";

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
    numeroRecepcion: "",
    lotId: "",
    lotesReales: [""],
    receivedAt: today,
    expiresAt: "",
    sinVencimiento: false,
    locations: [],
    riderLocation: "",
    materiales: [],
    arreglosEnPaleta: [],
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
        return [{ key, count: clip(item.count, 12), units: clip(item.units, 12), kg: clip(item.kg, 16), ubicacion: ubicacionSobrante(item.ubicacion) }];
      })
    : [];
  const receivedAt = /^\d{4}-\d{2}-\d{2}$/.test(clip(data.receivedAt, 10)) ? clip(data.receivedAt, 10) : today;
  const expiresRaw = clip(data.expiresAt, 10);
  const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) ? expiresRaw : "";
  const sinVencimiento = data.sinVencimiento === true || expiresRaw.toUpperCase() === "N/A";
  const locations = Array.isArray(data.locations)
    ? data.locations.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 16).map((id) => id.toUpperCase())
    : [];
  const riderRaw = clip(data.riderLocation, 16).toUpperCase();
  const riderLocation = /^\d{2}[ABCD]\d{2}$/.test(riderRaw) || esPasillo(riderRaw) ? riderRaw : "";
  const materiales = leerMateriales(data.materiales, products);
  const arreglosEnPaleta = leerArreglos(data.arreglosEnPaleta);
  const nextFromRows = Math.max(
    exceptions.reduce((max, row) => Math.max(max, row.key), 0),
    materiales.reduce((max, row) => Math.max(max, row.key, ...row.arreglos.map((arreglo) => arreglo.key), ...row.exceptions.map((excepcion) => excepcion.key)), 0),
    arreglosEnPaleta.reduce((max, row) => Math.max(max, row.key), 0),
  ) + 1;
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
    numeroRecepcion: clip(data.numeroRecepcion, 6).replace(/\D/g, ""),
    lotId: clip(data.lotId, 40).toUpperCase(),
    lotesReales: leerListaLotes(data.lotesReales, data.loteReal),
    receivedAt: receivedAt > today ? today : receivedAt,
    expiresAt,
    sinVencimiento,
    locations,
    riderLocation,
    materiales,
    arreglosEnPaleta,
  };
}

function leerListaLotes(raw: unknown, legacy: unknown) {
  const lista = Array.isArray(raw) ? raw : typeof legacy === "string" ? [legacy] : [];
  const filas = lista.flatMap((item) => (typeof item === "string" ? [clip(item, 40).trim().toUpperCase()] : []));
  const cortas = filas.slice(0, 12);
  return cortas.length ? cortas : [""];
}

function leerExcepcionesBorrador(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row, index) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const key = typeof item.key === "number" && Number.isFinite(item.key) ? item.key : index + 1;
    return [{ key, count: clip(item.count, 12), units: clip(item.units, 12), kg: clip(item.kg, 16), ubicacion: ubicacionSobrante(item.ubicacion) }];
  });
}

function leerArreglos(raw: unknown): ArregloBorrador[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row, index) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const key = typeof item.key === "number" && Number.isFinite(item.key) ? item.key : index + 1;
    return [{
      key,
      paquetes: clip(item.paquetes, 12),
      rollos: clip(item.rollos, 12),
      cada: clip(item.cada, 16),
      total: clip(item.total, 16),
      confirmar: item.confirmar === true,
    }];
  });
}

function leerMateriales(raw: unknown, products: Product[]): MaterialRecepcion[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row, index) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const productId = typeof item.productId === "string" && products.some((product) => product.id === item.productId) ? item.productId : firstProduct(products);
    const key = typeof item.key === "number" && Number.isFinite(item.key) ? item.key : index + 1;
    const expiresRaw = clip(item.expiresAt, 10);
    const locations = Array.isArray(item.locations)
      ? item.locations.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 16).map((id) => id.toUpperCase())
      : [];
    return [{
      key,
      productId,
      lotId: clip(item.lotId, 40).toUpperCase(),
      lotesReales: leerListaLotes(item.lotesReales, item.loteReal),
      expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) ? expiresRaw : "",
      sinVencimiento: item.sinVencimiento === true || expiresRaw.toUpperCase() === "N/A",
      donde: item.donde === "misma" ? "misma" : "propia",
      totalKg: clip(item.totalKg, 16),
      palletCount: clip(item.palletCount, 8),
      unitsPerPallet: clip(item.unitsPerPallet, 12),
      kgEach: clip(item.kgEach, 16),
      exceptions: leerExcepcionesBorrador(item.exceptions),
      locations,
      riderLocation: ubicacionSobrante(item.riderLocation),
      arreglos: leerArreglos(item.arreglos),
    }];
  });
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
  numeroInicial = 1,
  paletasReservadas = 0,
  siguienteLibre = numeroInicial,
}: {
  products: Product[];
  suppliers: { id: string; name: string }[];
  today: string;
  freeSlots: number;
  unavailable: string[];
  occupied: string[];
  edition?: { lotId: string; draft: ReceptionDraft };
  numeroInicial?: number;
  paletasReservadas?: number;
  siguienteLibre?: number;
}) {
  const [hydrated, setHydrated] = useState(Boolean(edition));
  const [draft, setDraft] = useState<ReceptionDraft | null>(edition?.draft ?? null);
  const [placementNote, setPlacementNote] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [objetivo, setObjetivo] = useState<"host" | number | null>(null);
  const [casilleroSobrante, setCasilleroSobrante] = useState<{ dueno: "host" | number; key: number } | null>(null);
  const [selector, setSelector] = useState(false);
  const router = useRouter();
  const [lotState, lotAction, lotPending] = useActionState(receiveLot, null);
  const [grupoState, grupoAction, grupoPending] = useActionState(recibirConMateriales, null);
  const registeredLot = (lotState && "saved" in lotState && lotState.lotId) || (grupoState && "saved" in grupoState && grupoState.lotId) || "";
  const lineasGuardadas = grupoState && "saved" in grupoState ? grupoState.lineas ?? [] : [];
  const variosMateriales = lineasGuardadas.length > 1;
  useEffect(() => {
    if (!registeredLot) return;
    if (!edition) writeDraft(null);
    setDraft(null);
    if (variosMateriales) return;
    router.push(`/inventario/${registeredLot}?ok=${edition ? "editada" : "entrada"}`);
  }, [registeredLot, router, edition, variosMateriales]);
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
  const numeroRecepcion = draft?.numeroRecepcion ?? "";
  const numeroRecepcionOk = /^\d{6}$/.test(numeroRecepcion);
  const lotesReales = draft?.lotesReales?.length ? draft.lotesReales : [""];
  const receivedAt = draft?.receivedAt ?? today;
  const expiresAt = draft?.expiresAt ?? "";
  const locations = draft?.locations ?? [];
  const riderLocation = draft?.riderLocation ?? "";
  const materiales = (draft?.materiales ?? []).map((material) => sinPaquetes(material, products.find((item) => item.id === material.productId)));
  const arreglosEnPaleta = draft?.arreglosEnPaleta ?? [];
  const algunaMisma = !edition && materiales.some((item) => item.donde === "misma");
  const enLineas = algunaMisma;
  const ubicarPorMaterial = !enLineas && materiales.length > 0 && materiales.every((item) => item.donde === "propia");
  useEffect(() => {
    if (!enLineas || arreglosEnPaleta.length > 0) return;
    setDraft((current) => {
      if (!current || (current.arreglosEnPaleta?.length ?? 0) > 0) return current;
      const primero = products.find((item) => item.id === current.productId);
      const pasado = arreglosDelPrimerMaterial(current, primero?.packaging === true, current.nextKey ?? 1);
      return { ...current, arreglosEnPaleta: pasado.arreglos, nextKey: pasado.nextKey };
    });
  }, [enLineas, arreglosEnPaleta.length, products]);
  const usaGrupo = materiales.length > 0 || enLineas;
  const state = usaGrupo ? grupoState : lotState;
  const pending = usaGrupo ? grupoPending : lotPending;
  const action = usaGrupo ? grupoAction : lotAction;
  function update(partial: Partial<ReceptionDraft>) {
    setDraft((current) => (current ? { ...current, ...partial } : current));
    if (!Object.prototype.hasOwnProperty.call(partial, "locations") && !Object.prototype.hasOwnProperty.call(partial, "riderLocation")) setPlacementNote(null);
  }
  const product = products.find((item) => item.id === productId);
  const sinVence = product?.packaging === true && draft?.sinVencimiento === true;
  const unitName = nombreUnidad(product);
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
  const palletTotal = enLineas ? 1 : plan.ok ? plan.pallets.length : 0;
  const full = freeSlots === 0;
  const slotsNeeded = full ? 0 : Math.min(palletTotal, freeSlots);
  const enPasillo = locations.length > 0 && locations.every((id) => {
    const numero = parsePasillo(id);
    return numero != null && numero > 0;
  });
  const chosen = enPasillo ? locations.slice(0, palletTotal) : locations.slice(0, slotsNeeded);
  const classicPlaced = enPasillo ? chosen : full ? [] : chosen;
  const casilleroHost = locations.find((id) => /^(\d{2}[ABCD]\d{2})$/.test(id) || (parsePasillo(id) ?? 0) > 0) ?? "";
  const placed = enLineas ? (casilleroHost ? [casilleroHost] : []) : classicPlaced;
  const rider = !enLineas && plan.ok ? plan.rider : null;
  const deEsta = [...new Set(placed)];
  const shareOptions = rider ? opcionesSobrante(deEsta, [], occupied) : [];
  const sobrantesHost = exceptions.filter((row) => row.count === "0");
  const riderElegido = sobrantesHost.map((row) => destinoResuelto(row.ubicacion || riderLocation, shareOptions, deEsta)).find((id) => id !== "") ?? "";
  const riderReady = !rider || (product?.packaging === true && sobrantesHost.every((row) => destinoResuelto(row.ubicacion || riderLocation, shareOptions, deEsta) !== ""));
  const parcialDesde = enLineas ? null : inicioArregloParcial(plan);
  const malaParcial = parcialDesde == null ? null : ubicacionParcialInvalida(placed, parcialDesde);
  const locationsReady = enLineas ? placed.length === 1 : palletTotal > 0 && classicPlaced.length === palletTotal && riderReady && malaParcial == null;
  const destinosUbicacion = ubicarPorMaterial
    ? [
        {
          id: "host" as const,
          nombre: product?.name || product?.code || "",
          codigo: product?.code ?? "",
          paletas: palletTotal,
          listas: palletTotal > 0 && placed.length === palletTotal,
        },
        ...materiales.map((material) => {
          const itemProduct = products.find((item) => item.id === material.productId);
          const paletas = paletasDe(material, itemProduct);
          return {
            id: material.key,
            nombre: itemProduct?.name || itemProduct?.code || "",
            codigo: itemProduct?.code ?? "",
            paletas,
            listas: paletas > 0 && material.locations.length === paletas,
          };
        }),
      ]
    : [];
  const labelCount = enLineas ? arreglosEnPaleta.length : palletTotal + (rider ? 1 : 0);
  const cierre = usaGrupo ? cierreRecepcion({ productos: products, measure, product, plan, summaryError, locationsReady, placed, arreglosEnPaleta: enLineas ? arreglosEnPaleta : [], materiales, receivedAt, occupied }) : null;
  const expiredAlready = !sinVence && expiresAt !== "" && expiresAt < today;

  function addException() {
    update({ exceptions: [...exceptions, { key: nextKey, count: "", units: "", kg: kgEach, ubicacion: "" }], nextKey: nextKey + 1 });
  }

  function cambiarMaterial(key: number, patch: Partial<MaterialRecepcion>, siguiente?: number) {
    update({
      materiales: materiales.map((item) => (item.key === key ? { ...item, ...patch } : item)),
      ...(siguiente != null ? { nextKey: siguiente } : {}),
    });
  }

  if (variosMateriales && grupoState && "saved" in grupoState) {
    const pedidos = (grupoState.planillas ?? []).map((fila) => ({
      lotId: fila.lotId,
      locationId: fila.locationId,
      pallet: fila.pallet,
      shared: fila.pallet == null,
    }));
    return (
      <div className="panel">
        <p role="status" className="max-w-xl text-sm leading-6">
          {edition
            ? "Recepción actualizada. El material nuevo queda retenido hasta que el administrador lo libere. Imprime de nuevo las planillas de todos los materiales, una hoja por paleta."
            : "Entrada registrada. Los lotes quedan retenidos hasta que el administrador los libere. Imprime las planillas de todos los materiales, una hoja por paleta."}
        </p>
        <BotonPlanilla pedidos={pedidos} className="btn mt-4">
          Imprimir todas las planillas
        </BotonPlanilla>
        <ul className="mt-4 grid gap-2">
          {lineasGuardadas.map((linea) => (
            <li key={linea.lotId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2 text-sm">
              <span>
                {linea.codigo}
                {linea.nombre && linea.nombre !== linea.codigo ? ` · ${linea.nombre}` : ""} · lote <span className="font-mono">{linea.lote}</span> · {formatInt(linea.hojas)} {linea.hojas === 1 ? "planilla" : "planillas"}
              </span>
              <Link className="btn-quiet" href={`/inventario/${encodeURIComponent(linea.lotId)}?ok=entrada`}>
                Abrir lote
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (registeredLot) {
    return (
      <div className="panel">
        <p role="status" className="max-w-xl text-sm leading-6">
          {edition
            ? "Recepción actualizada. Abriendo el lote para imprimir de nuevo las planillas."
            : "Entrada registrada. Los lotes quedan retenidos hasta que el administrador los libere. Abriendo la recepción para imprimir las planillas, una hoja por paleta."}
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
                Iniciar recepción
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
      {usaGrupo ? <input type="hidden" name="recepcion" value={JSON.stringify(payloadRecepcion({ supplierId, receivedAt, productId, lotId, lotesReales, expiresAt: sinVence ? "N/A" : expiresAt, totalKg: toNumber(totalKg), palletCount: toNumber(palletCount), unitsPerPallet: toNumber(unitsPerPallet), weightPerUnit: toNumber(kgEach), exceptions, locations: placed, riderLocation: riderElegido, arreglosEnPaleta: enLineas ? arreglosEnPaleta : [], materiales, products, occupied }))} /> : null}
      {state && "error" in state ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Número de Recepción
          <input
            className="field font-mono tabular-nums"
            name="numeroRecepcion"
            required
            inputMode="numeric"
            pattern="\d{6}"
            minLength={6}
            maxLength={6}
            autoComplete="off"
            placeholder="6 dígitos"
            aria-describedby="numero-recepcion-ayuda"
            value={numeroRecepcion}
            onChange={(event) => update({ numeroRecepcion: event.target.value.replace(/\D/g, "").slice(0, 6) })}
          />
          <span id="numero-recepcion-ayuda" className="mt-1 block font-normal text-stone-600">
            {edition && !edition.draft.numeroRecepcion
              ? "Esta recepción se registró sin número. Escríbelo para poder guardar."
              : "No se repite en otra recepción y no sale en las planillas."}
          </span>
        </label>
        <div className="hidden md:block" aria-hidden="true" />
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
              ? "Cinta de embalar. Cada bulto se registra en metros. Si el sobrante no alcanza para una paleta, pon 0 en la variación. Ese sobrante se guarda encima de una paleta y comparte su casillero. Esa ubicación se elige a mano."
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
        <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
          <label className="block text-sm font-medium">
            Lote Asignado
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
          <LotesReales values={lotesReales} named onChange={(rows) => update({ lotesReales: rows })} />
        </div>
        {enLineas ? null : (
          <label className="block text-sm font-medium md:col-span-2">
            {measure === "m" ? "Metros totales" : measure === "u" ? "Unidades totales" : "Kilos totales"}
            <input className="field" name="totalKg" type="number" min="0.001" step="0.001" required value={totalKg} onChange={(event) => update({ totalKg: event.target.value })} />
          </label>
        )}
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
      {!enLineas ? (
      <>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Arreglo del lote</legend>
        <p className="text-sm leading-6 text-stone-700">
          {measure === "m"
            ? "Paletas, bultos en cada paleta y metros de cada bulto. Con eso se calcula cuántos metros lleva cada paleta."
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
        <legend className="px-1 text-sm font-semibold">Añadir arreglo</legend>
        <p className="text-sm leading-6 text-stone-700">
          Estas paletas se suman al primer arreglo. Si el primero son 2 paletas de 40 {cuentaUnidad(40, unitName)} × {measure === "m" ? "15 mts" : measure === "u" ? "15 und" : "15 kg"} y aquí pones 1 paleta de 37 × {measure === "m" ? "15" : measure === "u" ? "15" : "15"}, el lote queda en 3 paletas.
          {product?.packaging ? " En material de empaque puedes poner 0 paletas. Ese sobrante puede ir al pasillo, ocupar un casillero propio o compartir el de una paleta." : ""}
        </p>
        {exceptions.length === 0 ? null : (
          <div className="mt-3 grid gap-3">
            {exceptions.map((row) => (
              <div key={row.key} className="grid gap-2">
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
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
                {row.count === "0" && product?.packaging ? (
                  <DestinoSobrante
                    enviar
                    value={destinoResuelto(row.ubicacion || riderLocation, shareOptions, deEsta)}
                    compartir={shareOptions}
                    onChange={(ubicacion) => update({ exceptions: exceptions.map((item) => (item.key === row.key ? { ...item, ubicacion } : item)) })}
                    onElegirCasillero={() => {
                      setObjetivo(null);
                      setCasilleroSobrante({ dueno: "host", key: row.key });
                    }}
                  />
                ) : (
                  <input type="hidden" name="exLocation" value="" />
                )}
              </div>
            ))}
          </div>
        )}
        <button className="btn-quiet mt-3" type="button" onClick={addException}>
          {exceptions.length === 0 ? "Añadir arreglo" : "Añadir otro arreglo"}
        </button>
      </fieldset>
      <div aria-live="polite" className="rounded-lg bg-paper px-4 py-3 text-sm leading-6">
        {plan.ok ? (
          <ul className="grid gap-1">
            {plan.lines.map((line, index) => (
              <li key={index}>
                {line.shared
                  ? measure === "m"
                    ? `Sobrante sin paleta: ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Mide ${qty(line.totalKg)}.`
                    : measure === "u"
                      ? `Sobrante sin paleta: ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Suma ${qty(line.totalKg)}.`
                      : `Sobrante sin paleta: ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Pesa ${qty(line.totalKg)}.`
                  : measure === "m"
                    ? `${formatInt(line.count)} ${line.count === 1 ? "paleta" : "paletas"} de ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Cada una mide ${qty(line.palletKg)}. Subtotal ${qty(line.totalKg)}.`
                    : measure === "u"
                      ? `${formatInt(line.count)} ${line.count === 1 ? "paleta" : "paletas"} de ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Cada una suma ${qty(line.palletKg)}. Subtotal ${qty(line.totalKg)}.`
                      : `${formatInt(line.count)} ${line.count === 1 ? "paleta" : "paletas"} de ${formatInt(line.units)} ${cuentaUnidad(line.units, unitName)} × ${qty(line.weightPerUnit)}. Cada una pesa ${qty(line.palletKg)}. Subtotal ${qty(line.totalKg)}.`}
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
      </>
      ) : (
        <fieldset className="rounded-lg border border-line p-4">
          <legend className="px-1 text-sm font-semibold">Etiqueta 1</legend>
          <p className="text-sm leading-6 text-stone-700">Misma forma que las otras etiquetas. Cada arreglo imprime su planilla y todas quedan en el mismo casillero.</p>
          <EditorArreglos
            medida={measure}
            empaque={product?.packaging === true}
            arreglos={arreglosEnPaleta}
            onChange={(rows) => update({ arreglosEnPaleta: rows })}
          />
          <button className="btn-quiet mt-3" type="button" onClick={() => update({ arreglosEnPaleta: [...arreglosEnPaleta, arregloVacio(nextKey)], nextKey: nextKey + 1 })}>
            Otro arreglo
          </button>
        </fieldset>
      )}
      <>
          {materiales.map((material, index) => {
            const materialProduct = products.find((item) => item.id === material.productId);
            const materialMeasure = materialProduct?.measure ?? "kg";
            const materialUnit = nombreUnidad(materialProduct);
            const materialEmpaque = materialProduct?.packaging === true;
            const materialPlan = material.donde === "propia" ? planDeMaterial(material, materialProduct) : null;
            const materialEntered = toNumber(material.totalKg);
            const materialAligned = materialPlan?.ok === true && materialEntered != null && materialEntered > 0 && sameWeight(materialPlan.totalKg, materialEntered);
            const materialTotalLabel = materialMeasure === "m" ? "Metros totales" : materialMeasure === "u" ? "Unidades totales" : "Kilos totales";
            return (
              <fieldset key={material.key} className="rounded-lg border border-line p-4">
                <legend className="px-1 text-sm font-semibold">Material {index + 2}</legend>
                <div className="grid gap-3 md:grid-cols-2">
                  <ProductoCampo
                    products={products}
                    value={material.productId}
                    onChange={(id) => {
                      const siguiente = products.find((item) => item.id === id);
                      const deSacosABultos = usaSacos(materialProduct) && !usaSacos(siguiente);
                      cambiarMaterial(material.key, {
                        productId: id,
                        ...(siguiente?.packaging ? {} : { sinVencimiento: false }),
                        ...(deSacosABultos ? { arreglos: material.arreglos.map((arreglo) => ({ ...arreglo, paquetes: "", rollos: arreglo.paquetes || arreglo.rollos })) } : {}),
                      });
                    }}
                  />
                  <div className="grid gap-3 md:col-span-2 md:grid-cols-2">
                    <label className="block text-sm font-medium">
                      Lote Asignado
                      <input className="field font-mono uppercase" maxLength={40} value={material.lotId} onChange={(event) => cambiarMaterial(material.key, { lotId: event.target.value.toUpperCase() })} />
                    </label>
                    <LotesReales values={material.lotesReales?.length ? material.lotesReales : [""]} onChange={(rows) => cambiarMaterial(material.key, { lotesReales: rows })} />
                  </div>
                  <div className="block text-sm font-medium">
                    <label>
                      Fecha de vencimiento
                      <input className="field disabled:bg-paper" type="date" min={receivedAt} disabled={materialEmpaque && material.sinVencimiento === true} value={material.expiresAt} onChange={(event) => cambiarMaterial(material.key, { expiresAt: event.target.value })} />
                    </label>
                    {materialEmpaque ? (
                      <label className="mt-2 flex items-start gap-2 font-normal text-stone-700">
                        <input className="mt-1" type="checkbox" checked={material.sinVencimiento === true} onChange={(event) => cambiarMaterial(material.key, { sinVencimiento: event.target.checked })} />
                        La fecha de vencimiento no aplica
                      </label>
                    ) : null}
                  </div>
                </div>
                {edition ? (
                  <p className="mt-3 text-sm leading-6 text-stone-700">Este material nuevo va en sus propias paletas y queda retenido hasta que lo liberes.</p>
                ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className={material.donde === "propia" ? "btn" : "btn-quiet"}
                    type="button"
                    onClick={() => {
                      const siguientes = materiales.map((item) => (item.key === material.key ? { ...item, donde: "propia" as const } : item));
                      update({
                        materiales: siguientes,
                        ...(siguientes.some((item) => item.donde === "misma") ? {} : { arreglosEnPaleta: [] }),
                      });
                    }}
                  >
                    Paleta Aparte
                  </button>
                  <button
                    className={material.donde === "misma" ? "btn" : "btn-quiet"}
                    type="button"
                    onClick={() => {
                      const semilla = arreglosEnPaleta.length === 0 && draft ? arreglosDelPrimerMaterial(draft, product?.packaging === true, nextKey) : null;
                      update({
                        materiales: materiales.map((item) => (item.key === material.key ? { ...item, donde: "misma" } : item)),
                        ...(semilla ? { arreglosEnPaleta: semilla.arreglos, nextKey: semilla.nextKey } : {}),
                      });
                    }}
                  >
                    Misma Paleta
                  </button>
                </div>
                )}
                {material.donde === "misma" ? (
                  <div className="mt-3">
                    <p className="text-sm leading-6 text-stone-700">Cada arreglo imprime su planilla en el casillero de la primera paleta.</p>
                    <EditorArreglos medida={materialMeasure} empaque={materialEmpaque} conPaquetes={false} arreglos={material.arreglos} onChange={(rows) => cambiarMaterial(material.key, { arreglos: rows })} />
                    <button className="btn-quiet mt-3" type="button" onClick={() => cambiarMaterial(material.key, { arreglos: [...material.arreglos, arregloVacio(nextKey)] }, nextKey + 1)}>
                      Otro arreglo
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid gap-3">
                    <label className="block text-sm font-medium">
                      {materialTotalLabel}
                      <input className="field" type="number" min="0.001" step="0.001" value={material.totalKg} onChange={(event) => cambiarMaterial(material.key, { totalKg: event.target.value })} />
                    </label>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block text-sm font-medium">
                        Paletas
                        <input className="field" type="number" min={1} step={1} value={material.palletCount} onChange={(event) => cambiarMaterial(material.key, { palletCount: event.target.value })} />
                      </label>
                      <label className="block text-sm font-medium">
                        {materialUnit} por paleta
                        <input className="field" type="number" min={1} step={1} value={material.unitsPerPallet} onChange={(event) => cambiarMaterial(material.key, { unitsPerPallet: event.target.value })} />
                      </label>
                      <label className="block text-sm font-medium">
                        {materialMeasure === "m" ? `Mts por ${materialUnit}` : materialMeasure === "u" ? `Und por ${materialUnit}` : `Kg por ${materialUnit}`}
                        <input className="field" type="number" min="0.001" step="0.001" value={material.kgEach} onChange={(event) => cambiarMaterial(material.key, { kgEach: event.target.value })} />
                      </label>
                    </div>
                    <div className="rounded-lg border border-line p-3">
                      <p className="text-sm font-semibold">Añadir arreglo</p>
                      <p className="mt-1 text-sm leading-6 text-stone-700">
                        Estas paletas se suman al arreglo de este material.
                        {materialEmpaque ? " En material de empaque puedes poner 0 paletas. Ese sobrante puede ir al pasillo, ocupar un casillero propio o compartir el de una paleta." : ""}
                      </p>
                      {(material.exceptions ?? []).length === 0 ? null : (
                        <div className="mt-3 grid gap-3">
                          {material.exceptions.map((row) => {
                            const propiasMaterial = material.locations;
                            const otrasMaterial = [...placed, ...materiales.filter((item) => item.key !== material.key && item.donde === "propia").flatMap((item) => item.locations)];
                            const compartirMaterial = opcionesSobrante(propiasMaterial, otrasMaterial, occupied);
                            return (
                            <div key={row.key} className="grid gap-2">
                              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                                <label className="block text-sm font-medium">
                                  Paletas
                                  <input className="field" type="number" min={materialEmpaque ? 0 : 1} step={1} value={row.count} onChange={(event) => cambiarMaterial(material.key, { exceptions: material.exceptions.map((item) => (item.key === row.key ? { ...item, count: event.target.value } : item)) })} />
                                </label>
                                <label className="block text-sm font-medium">
                                  {row.count === "0" ? "Unidades del sobrante" : `${materialUnit} por paleta`}
                                  <input className="field" type="number" min={1} step={1} value={row.units} onChange={(event) => cambiarMaterial(material.key, { exceptions: material.exceptions.map((item) => (item.key === row.key ? { ...item, units: event.target.value } : item)) })} />
                                </label>
                                <label className="block text-sm font-medium">
                                  {materialMeasure === "m" ? `Mts por ${materialUnit}` : materialMeasure === "u" ? `Und por ${materialUnit}` : `Kg por ${materialUnit}`}
                                  <input className="field" type="number" min="0.001" step="0.001" value={row.kg} onChange={(event) => cambiarMaterial(material.key, { exceptions: material.exceptions.map((item) => (item.key === row.key ? { ...item, kg: event.target.value } : item)) })} />
                                </label>
                                <button className="btn-quiet" type="button" onClick={() => cambiarMaterial(material.key, { exceptions: material.exceptions.filter((item) => item.key !== row.key) })}>
                                  Quitar
                                </button>
                              </div>
                              {row.count === "0" && materialEmpaque ? (
                                <DestinoSobrante
                                  value={destinoResuelto(row.ubicacion || material.riderLocation, compartirMaterial, propiasMaterial)}
                                  compartir={compartirMaterial}
                                  onChange={(ubicacion) => cambiarMaterial(material.key, { exceptions: material.exceptions.map((item) => (item.key === row.key ? { ...item, ubicacion } : item)) })}
                                  onElegirCasillero={() => {
                                    setObjetivo(null);
                                    setCasilleroSobrante({ dueno: material.key, key: row.key });
                                  }}
                                />
                              ) : null}
                            </div>
                            );
                          })}
                        </div>
                      )}
                      <button className="btn-quiet mt-3" type="button" onClick={() => cambiarMaterial(material.key, { exceptions: [...(material.exceptions ?? []), { key: nextKey, count: "", units: "", kg: material.kgEach, ubicacion: "" }] }, nextKey + 1)}>
                        {(material.exceptions ?? []).length === 0 ? "Añadir arreglo" : "Añadir otro arreglo"}
                      </button>
                    </div>
                    <div aria-live="polite" className="rounded-lg bg-paper px-4 py-3 text-sm leading-6">
                      {materialPlan?.ok ? (
                        <ul className="grid gap-1">
                          {materialPlan.lines.map((line, lineIndex) => (
                            <li key={lineIndex}>
                              {line.shared
                                ? `Sobrante sin paleta: ${formatInt(line.units)} ${cuentaUnidad(line.units, materialUnit)} × ${formatQty(line.weightPerUnit, materialMeasure)}.`
                                : `${formatInt(line.count)} ${line.count === 1 ? "paleta" : "paletas"} de ${formatInt(line.units)} ${cuentaUnidad(line.units, materialUnit)} × ${formatQty(line.weightPerUnit, materialMeasure)}. Subtotal ${formatQty(line.totalKg, materialMeasure)}.`}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p>{materialPlan?.error ?? "Completa el arreglo."}</p>
                      )}
                      <p className="mt-2 font-semibold tabular-nums">Total del arreglo: {materialPlan?.ok ? formatQty(materialPlan.totalKg, materialMeasure) : "—"}</p>
                      {materialPlan?.ok && materialAligned ? <p className="mt-1">Los totales coinciden con el arreglo.</p> : null}
                      {materialPlan?.ok && materialEntered != null && !materialAligned ? (
                        <p className="mt-1 text-red-900">{weightGapMessage(materialPlan.totalKg, materialEntered, materialMeasure)}</p>
                      ) : null}
                      {materialPlan?.ok && materialEntered == null ? <p className="mt-1 text-red-900">Indica {materialTotalLabel.toLowerCase()} de este material.</p> : null}
                      {materialPlan?.ok && !materialAligned ? (
                        <button className="btn-quiet mt-3" type="button" onClick={() => cambiarMaterial(material.key, { totalKg: String(materialPlan.totalKg) })}>
                          Usar {formatQty(materialPlan.totalKg, materialMeasure)} como {materialTotalLabel.toLowerCase()}
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
                <button className="btn-quiet mt-3" type="button" onClick={() => update({ materiales: materiales.filter((item) => item.key !== material.key) })}>
                  Quitar material
                </button>
              </fieldset>
            );
          })}
          <div>
            <button
              className="btn-quiet"
              type="button"
              onClick={() => update({
                materiales: [...materiales, materialVacio(nextKey, firstProduct(products))],
                nextKey: nextKey + 1,
              })}
            >
              Agregar otro material
            </button>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-700">
              {edition
                ? "Si en esta recepción faltó cargar un material, agrégalo aquí con sus kilos y su arreglo. Se guarda como un lote nuevo con el mismo proveedor y la misma fecha de recepción."
                : "Si en el mismo camión llega otro material, agrégalo aquí. En su propia paleta lleva sus kilos y su arreglo. La ubicación de todas se elige al final."}
            </p>
          </div>
          {cierre ? (
            <div aria-live="polite" className="rounded-lg bg-paper px-4 py-3 text-sm leading-6">
              {cierre.lineas.length > 0 ? (
                <ul className="grid gap-1">
                  {cierre.lineas.map((linea) => (
                    <li key={linea.key} className={linea.aviso ? "text-red-900" : undefined}>
                      {linea.texto}
                      {linea.aviso ? ` ${linea.aviso}` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-2 font-semibold">{cierre.resumen}</p>
              {cierre.aviso ? <p className="mt-1 text-red-900">{cierre.aviso}</p> : null}
            </div>
          ) : null}
      </>
      {expiredAlready ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">Este lote ya está vencido. Se puede registrar, y el despacho normal lo va a bloquear.</p>
      ) : null}
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Ubicación</legend>
        {enLineas ? (
          <p className="text-sm leading-6">Elige el casillero o el pasillo de la paleta. Todos los materiales de esta paleta quedan juntos en ese lugar.</p>
        ) : algunaMisma ? (
          <p className="text-sm leading-6">Elige un casillero por paleta, o un pasillo. Los materiales en esta misma paleta quedan donde va la paleta 1.</p>
        ) : ubicarPorMaterial ? (
          <p className="text-sm leading-6">
            Cada materia prima se ubica por separado. Al elegir la ubicación, primero seleccionas cuál vas a ordenar. Los casilleros de una que ya ordenaste no aparecen para las demás.
          </p>
        ) : full ? (
          <p className="text-sm leading-6">Los racks llegaron a su capacidad máxima. Elige un pasillo para guardar las paletas de forma temporal.</p>
        ) : (
          <p className="text-sm leading-6">
            Elige un rack y después cada casillero libre, uno por paleta. Si prefieres dejarlas temporalmente, abre la elección y usa Pasillo.
          </p>
        )}
        {parcialDesde != null ? (
          <p className="mt-2 text-sm leading-6 text-stone-700">Las paletas del arreglo parcial solo se guardan en los niveles A y B, o en el pasillo.</p>
        ) : null}
        <button className="btn-quiet mt-3" type="button" disabled={ubicarPorMaterial ? destinosUbicacion.every((item) => item.paletas === 0) : palletTotal === 0} onClick={() => (ubicarPorMaterial ? setSelector(true) : setObjetivo("host"))}>
          {ubicarPorMaterial ? "Elegir ubicación" : (enLineas ? placed.length : chosen.length) > 0 ? "Cambiar ubicación" : "Elegir ubicación"}
        </button>
        {ubicarPorMaterial ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {destinosUbicacion.map((item) => (
              <li key={String(item.id)}>
                {item.nombre}{item.codigo && item.codigo !== item.nombre ? ` · ${item.codigo}` : ""} · {formatInt(item.paletas)} {item.paletas === 1 ? "paleta" : "paletas"} · {item.listas ? "ubicada" : "falta ubicar"}
              </li>
            ))}
          </ul>
        ) : null}
        {placementNote ? (
          <p role="status" className="mt-3 rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm leading-6 text-[#143d2c]">
            {placementNote}
          </p>
        ) : null}
        {!ubicarPorMaterial && chosen.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {placed.map((id, index) => (
              <li key={`${id}-${index}`} className="rounded-md bg-paper px-2 py-1 font-mono text-xs">
                P{cifrasPaleta(numeroPaleta(index, 0, numeroInicial, paletasReservadas, siguienteLibre))} · {esPasillo(id) ? formatLocation(id) : id}
              </li>
            ))}
          </ul>
        ) : null}
        {!ubicarPorMaterial && !enPasillo && palletTotal > 0 && placed.length !== palletTotal ? (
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
        {malaParcial ? <p className="mt-2 text-sm text-red-900">{avisoUbicacionParcial(malaParcial)}</p> : null}
        {rider && !riderReady ? <p className="mt-2 text-sm text-red-900">Falta elegir dónde se guarda cada sobrante.</p> : null}
      </fieldset>
      {selector ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#071422]/60 p-4" onClick={() => objetivo == null && setSelector(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="elegir-material-titulo" className="grid w-full max-w-lg gap-3 rounded-xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="elegir-material-titulo" className="text-lg font-semibold">Elegir materia prima</h2>
            <p className="text-sm leading-6 text-stone-700">Selecciona cuál vas a ubicar. Cuando termines, Volver te regresa aquí. La que ya tiene sus casilleros queda en gris y puedes entrar de nuevo para cambiarla.</p>
            <div className="grid gap-2">
              {destinosUbicacion.map((item) => (
                <button
                  key={String(item.id)}
                  className={item.listas ? "inline-flex w-full items-center justify-between gap-3 rounded-lg bg-stone-300 px-4 py-3 text-left text-sm font-semibold text-stone-700 hover:bg-stone-400" : "btn w-full justify-between"}
                  type="button"
                  disabled={item.paletas === 0}
                  onClick={() => setObjetivo(item.id)}
                >
                  <span className="grid text-left">
                    <span>{item.nombre}</span>
                    {item.codigo && item.codigo !== item.nombre ? <span className="text-xs font-normal">{item.codigo}</span> : null}
                  </span>
                  <span className="shrink-0 font-normal">{formatInt(item.paletas)} {item.paletas === 1 ? "paleta" : "paletas"}</span>
                </button>
              ))}
            </div>
            <button className="btn-quiet justify-self-start" type="button" onClick={() => setSelector(false)}>
              Cerrar
            </button>
          </div>
        </div>
      ) : null}
      <LocationPicker
        open={objetivo != null}
        listoLabel={selector ? "Volver" : "Listo"}
        palletTotal={objetivo === "host" ? palletTotal : paletasDe(materiales.find((item) => item.key === objetivo), products.find((item) => item.id === materiales.find((material) => material.key === objetivo)?.productId))}
        unavailable={[...unavailable, ...(objetivo === "host" ? materiales.flatMap((item) => item.locations) : [...locations, ...materiales.filter((item) => item.key !== objetivo).flatMap((item) => item.locations)])]}
        value={objetivo === "host" ? (enLineas ? placed : chosen) : (materiales.find((item) => item.key === objetivo)?.locations ?? [])}
        notice={objetivo === "host" ? placementNote : null}
        numeroDe={(index) => numeroPaleta(index, previasDe(objetivo, palletTotal, materiales, products), numeroInicial, paletasReservadas, siguienteLibre)}
        parcialDesde={objetivo === "host" ? parcialDesde : inicioArregloParcial(planDeMaterial(materiales.find((item) => item.key === objetivo), products.find((item) => item.id === materiales.find((material) => material.key === objetivo)?.productId)))}
        onChange={(next) => {
          if (objetivo === "host") {
            setPlacementNote(null);
            update({ locations: next });
            return;
          }
          if (typeof objetivo === "number") cambiarMaterial(objetivo, { locations: next });
        }}
        onFill={(next, modo) => {
          if (objetivo !== "host") {
            if (typeof objetivo === "number") cambiarMaterial(objetivo, { locations: next });
          } else {
            update({ locations: next });
            const faltan = Math.max(0, palletTotal - next.length);
            const rack = next[0]?.slice(0, 2) ?? "";
            const note = modo === "aqui"
              ? next.length === 0
                ? "En este rack no quedan casilleros libres desde el nivel A, profundidad 01."
                : `${next.length === 1 ? "Se ordenó 1 paleta" : `Se ordenaron ${formatInt(next.length)} paletas`} desde el rack ${rack}, nivel A, profundidad 01.${faltan > 0 ? ` En este rack no cupieron ${formatInt(faltan)} más.` : ""}`
              : placementNotice(next, faltan);
            setPlacementNote(rider ? `${note} El sobrante queda fuera de este orden: elige su casillero a mano.` : note);
          }
          if (modo === "aqui" && next.length > 0) setObjetivo(null);
        }}
        onClose={() => setObjetivo(null)}
      />
      <LocationPicker
        open={casilleroSobrante != null}
        listoLabel="Listo"
        palletTotal={1}
        single
        sinPasillo
        unavailable={[...unavailable, ...placed, ...materiales.flatMap((item) => item.locations)]}
        value={[]}
        onChange={(next) => {
          const id = next.find((item) => /^\d{2}[ABCD]\d{2}$/.test(item)) ?? "";
          if (!casilleroSobrante || !id) return;
          if (casilleroSobrante.dueno === "host") {
            update({ exceptions: exceptions.map((item) => (item.key === casilleroSobrante.key ? { ...item, ubicacion: id } : item)) });
          } else {
            cambiarMaterial(casilleroSobrante.dueno, {
              exceptions: (materiales.find((item) => item.key === casilleroSobrante.dueno)?.exceptions ?? []).map((item) => (item.key === casilleroSobrante.key ? { ...item, ubicacion: id } : item)),
            });
          }
          setCasilleroSobrante(null);
        }}
        onClose={() => setCasilleroSobrante(null)}
      />
      <input type="hidden" name="mode" value="slots" />
      <input type="hidden" name="riderLocation" value={riderElegido} />
      {placed.map((id, index) => (
        <input key={`${id}-${index}`} type="hidden" name="locationId" value={id} />
      ))}
      {edition ? (
        <p className="text-sm leading-6 text-stone-600">Al guardar se reemplazan las paletas de este lote y las planillas salen con estos datos la próxima vez que las imprimas.</p>
      ) : (
        <p className="text-sm leading-6 text-stone-600">Esta recepción queda guardada en este equipo. Sale de la pantalla y, al volver, sigue como la dejaste.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="submit" disabled={pending || !numeroRecepcionOk || lotId.trim() === "" || supplierId === "" || productId === "" || (usaGrupo ? cierre == null || !cierre.ok : summaryError != null || !locationsReady)}>
          {pending
            ? "Guardando…"
            : edition
              ? "Guardar cambios"
              : usaGrupo && cierre
                ? `Registrar entrada y generar ${formatInt(cierre.planillas)} ${cierre.planillas === 1 ? "planilla" : "planillas"}`
                : labelCount > 1
                  ? `Registrar entrada y generar ${formatInt(labelCount)} etiquetas`
                  : "Registrar entrada"}
        </button>
        {edition ? (
          <Link className="btn-danger" href={`/inventario/${encodeURIComponent(edition.lotId)}`}>
            Cancelar edición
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
                  setObjetivo(null);
                  setSelector(false);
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

function arregloVacio(key: number): ArregloBorrador {
  return { key, paquetes: "", rollos: "", cada: "", total: "", confirmar: false };
}

function usaSacos(product: Product | undefined) {
  return product?.packaging !== true && (product?.measure ?? "kg") === "kg";
}

/** Los materiales agregados a la recepción solo piden bultos y cantidad por bulto. */
function sinPaquetes(material: MaterialRecepcion, product: Product | undefined): MaterialRecepcion {
  if (usaSacos(product)) return material;
  if (material.arreglos.every((arreglo) => arreglo.paquetes === "")) return material;
  return {
    ...material,
    arreglos: material.arreglos.map((arreglo) => {
      if (arreglo.paquetes === "") return arreglo;
      const paquetes = entero(arreglo.paquetes);
      const rollos = entero(arreglo.rollos);
      const bultos = paquetes != null && paquetes > 0 ? String(rollos != null && rollos > 0 ? paquetes * rollos : paquetes) : arreglo.rollos;
      return { ...arreglo, paquetes: "", rollos: bultos };
    }),
  };
}

function materialVacio(key: number, productId: string): MaterialRecepcion {
  return {
    key,
    productId,
    lotId: "",
    expiresAt: "",
    sinVencimiento: false,
    donde: "propia",
    totalKg: "",
    palletCount: "30",
    unitsPerPallet: "20",
    kgEach: "25",
    exceptions: [],
    locations: [],
    arreglos: [arregloVacio(1)],
  };
}

/** Pasa el arreglo ya escrito del primer material a las líneas de "Etiqueta 1", para no volver a escribirlo. */
function arreglosDelPrimerMaterial(
  datos: { palletCount: string; unitsPerPallet: string; kgEach: string; exceptions: { count: string; units: string; kg: string }[] },
  empaque: boolean,
  desde: number,
) {
  let key = desde;
  const linea = (unidades: string, cada: string): ArregloBorrador => {
    const row = empaque
      ? { key, paquetes: "", rollos: unidades, cada, total: "", confirmar: false }
      : { key, paquetes: unidades, rollos: "", cada, total: "", confirmar: false };
    key += 1;
    return row;
  };
  const arreglos = [linea(datos.unitsPerPallet, datos.kgEach)];
  for (const extra of datos.exceptions) {
    const cuenta = entero(extra.count);
    if (cuenta == null || (cuenta === 0 && !empaque)) continue;
    arreglos.push(linea(extra.units, extra.kg));
  }
  return { arreglos, nextKey: key };
}

/** En recepción, el material de empaque en unidades o metros se cuenta en bultos. La materia prima conserva su unidad. */
function nombreUnidad(product: Product | undefined) {
  const unit = product?.unit || "unidad";
  if (product?.packaging !== true) return unit;
  const medida = product.measure ?? "kg";
  return medida !== "kg" || unit.trim().toLowerCase() === "rollo" ? "bulto" : unit;
}

function cuentaUnidad(cantidad: number, unit: string) {
  return unit === "bulto" && cantidad !== 1 ? "bultos" : unit;
}

function entero(raw: string) {
  if (!/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

function decimal(raw: string) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function numeroPaleta(index: number, previas: number, numeroInicial: number, paletasReservadas: number, siguienteLibre: number) {
  const absoluto = previas + index;
  if (absoluto < paletasReservadas) return numeroInicial + absoluto;
  return siguienteLibre + (absoluto - paletasReservadas);
}

function previasDe(objetivo: "host" | number | null, palletTotal: number, materiales: MaterialRecepcion[], products: Product[]) {
  if (objetivo == null || objetivo === "host") return 0;
  let total = palletTotal;
  for (const material of materiales) {
    if (material.key === objetivo) break;
    total += paletasDe(material, products.find((item) => item.id === material.productId));
  }
  return total;
}

function ubicacionSobrante(raw: unknown) {
  const id = clip(raw, 16).toUpperCase();
  return /^\d{2}[ABCD]\d{2}$/.test(id) || esPasillo(id) ? id : "";
}

function otrasDe(placed: string[], materiales: MaterialRecepcion[], key: number) {
  return [
    ...placed,
    ...materiales.filter((item) => item.key !== key && item.donde === "propia").flatMap((item) => item.locations),
  ];
}

function destinoResuelto(guardada: string | undefined, opciones: { id: string }[], propias: string[]) {
  const raw = ubicacionSobrante(guardada);
  const pasillo = parsePasillo(raw);
  if (pasillo != null && pasillo > 0) return raw;
  if (opciones.some((option) => option.id === raw)) return raw;
  if (/^\d{2}[ABCD]\d{2}$/.test(raw) && !opciones.some((option) => option.id === raw)) return raw;
  const unicas = [...new Set(propias.map((id) => id.toUpperCase()).filter((id) => ubicacionSobrante(id)))];
  if (!raw && unicas.length === 1) return unicas[0];
  return "";
}

function DestinoSobrante({
  value,
  compartir,
  onChange,
  onElegirCasillero,
  enviar = false,
}: {
  value: string;
  compartir: { id: string; group: "Esta recepción" | "Ya ocupado" }[];
  onChange: (ubicacion: string) => void;
  onElegirCasillero: () => void;
  enviar?: boolean;
}) {
  const propio = /^\d{2}[ABCD]\d{2}$/.test(value) && !compartir.some((option) => option.id === value);
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <label className="block text-sm font-medium">
        Dónde se guarda este sobrante
        <select className="field" name={enviar ? "exLocation" : undefined} required={enviar} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Elige pasillo, casillero propio o uno compartido</option>
          <optgroup label="Pasillo">
            {Array.from({ length: PASILLO_COUNT }, (_, index) => pasilloId(index + 1)).map((id) => (
              <option key={id} value={id}>
                {formatLocation(id)}
              </option>
            ))}
          </optgroup>
          {["Esta recepción", "Ya ocupado"].map((group) => {
            const rows = compartir.filter((option) => option.group === group);
            if (rows.length === 0) return null;
            return (
              <optgroup key={group} label={group === "Esta recepción" ? "Compartir esta recepción" : "Compartir casillero ocupado"}>
                {rows.map((option) => (
                  <option key={`${group}-${option.id}`} value={option.id}>
                    {esPasillo(option.id) ? formatLocation(option.id) : option.id}
                  </option>
                ))}
              </optgroup>
            );
          })}
          {propio ? (
            <optgroup label="Casillero propio">
              <option value={value}>{value}</option>
            </optgroup>
          ) : null}
        </select>
      </label>
      <button className="btn-quiet" type="button" onClick={onElegirCasillero}>
        Casillero propio
      </button>
      {value === "" ? <p className="text-sm text-red-900 sm:col-span-2">Falta elegir dónde se guarda este sobrante.</p> : null}
    </div>
  );
}

function opcionesSobrante(propias: string[], otras: string[], occupied: string[]) {
  const deEsta = [...new Set(propias.map((id) => id.toUpperCase()).filter((id) => ubicacionSobrante(id)))];
  const extra = [...new Set(otras.map((id) => id.toUpperCase()).filter((id) => ubicacionSobrante(id) && !deEsta.includes(id)))];
  const ocupados = [...new Set(occupied.map((id) => id.toUpperCase()).filter((id) => /^\d{2}[ABCD]\d{2}$/.test(id) && !deEsta.includes(id) && !extra.includes(id)))];
  return [
    ...deEsta.map((id) => ({ id, group: "Esta recepción" as const })),
    ...extra.map((id) => ({ id, group: "Esta recepción" as const })),
    ...ocupados.map((id) => ({ id, group: "Ya ocupado" as const })),
  ];
}

function paletasDe(material: MaterialRecepcion | undefined, product: Product | undefined) {
  const plan = planDeMaterial(material, product);
  return plan.ok ? plan.pallets.length : 0;
}

function planDeMaterial(material: MaterialRecepcion | undefined, product: Product | undefined) {
  if (!material) return planReception({ palletCount: null, unitsPerPallet: null, weightPerUnit: null, exceptions: [] });
  return planReception({
    palletCount: toNumber(material.palletCount),
    unitsPerPallet: toNumber(material.unitsPerPallet),
    weightPerUnit: toNumber(material.kgEach),
    packaging: product?.packaging === true,
    measure: product?.measure ?? "kg",
    exceptions: (material.exceptions ?? []).map((row) => ({
      count: toNumber(row.count),
      units: toNumber(row.units),
      weightPerUnit: toNumber(row.kg),
    })),
  });
}

function describirArreglo(arreglo: ArregloBorrador, medida: Measure, empaque: boolean) {
  const kilos = !empaque && medida === "kg";
  const paquetes = arreglo.paquetes.trim() === "" ? 0 : entero(arreglo.paquetes);
  const rollos = kilos ? 1 : entero(arreglo.rollos);
  const cada = decimal(arreglo.cada);
  const suelto = !kilos && paquetes === 0;
  if (paquetes == null || paquetes < 0 || rollos == null || cada == null || rollos <= 0 || cada <= 0 || (!suelto && paquetes <= 0)) return null;
  const piezas = suelto ? rollos : paquetes * rollos;
  const calculado = piezas * cada;
  const escrito = arreglo.total.trim() === "" ? null : decimal(arreglo.total);
  const aviso = escrito != null && Math.abs(escrito - calculado) > 0.0005 && !arreglo.confirmar ? `El cálculo da ${calculado} y el total escrito es ${escrito}.` : null;
  const total = escrito != null && arreglo.confirmar ? escrito : calculado;
  const base = kilos
    ? `${paquetes} sacos × ${cada} kg`
    : suelto
      ? rollos === 1
        ? `1 bulto × ${cada}`
        : `${rollos} bultos × ${cada}`
      : paquetes === 1 && rollos === 1
        ? `1 bulto × ${cada}`
        : `${paquetes} paquetes × ${rollos} bultos × ${cada}`;
  const unidad = medida === "kg" ? "kg" : medida === "m" ? "m" : "unidades";
  return { texto: `${base} = ${medida === "u" ? formatInt(total) : total} ${unidad}`, aviso, total, bultos: suelto ? rollos : paquetes, medida };
}

function cierreRecepcion(args: {
  productos: Product[];
  measure: Measure;
  product: Product | undefined;
  plan: ReturnType<typeof planReception>;
  summaryError: string | null;
  locationsReady: boolean;
  placed: string[];
  arreglosEnPaleta: ArregloBorrador[];
  materiales: MaterialRecepcion[];
  receivedAt: string;
  occupied: string[];
}) {
  const lineas: { key: string; texto: string; aviso: string | null }[] = [];
  let planillas = 0;
  let casilleros = 0;
  let bultos = 0;
  let aviso: string | null = null;
  const totales = new Map<Measure, number>();
  const usados = new Set<string>();
  function ocupar(id: string) {
    if (esPasillo(id)) return;
    if (usados.has(id)) aviso = aviso ?? `El casillero ${id} está repetido.`;
    usados.add(id);
  }
  if (args.arreglosEnPaleta.length > 0) {
    const conDatos = args.arreglosEnPaleta.filter((arreglo) => arreglo.paquetes.trim() !== "" || arreglo.rollos.trim() !== "" || arreglo.cada.trim() !== "" || arreglo.total.trim() !== "");
    const filas = conDatos.length > 0 ? conDatos : args.arreglosEnPaleta;
    for (const arreglo of filas) {
      const linea = describirArreglo(arreglo, args.measure, args.product?.packaging === true);
      if (!linea) {
        aviso = aviso ?? "Completa los arreglos de esta paleta.";
        continue;
      }
      lineas.push({ key: `host-${arreglo.key}`, texto: `${args.product?.code ?? "Material"} · ${linea.texto}`, aviso: linea.aviso });
      planillas += 1;
      bultos += linea.bultos;
      totales.set(linea.medida, (totales.get(linea.medida) ?? 0) + linea.total);
      if (linea.aviso) aviso = aviso ?? linea.aviso;
    }
    if (!args.locationsReady) aviso = aviso ?? "Falta el casillero de la paleta.";
    for (const id of args.placed) ocupar(id);
    casilleros = args.placed.filter((id) => !esPasillo(id)).length;
  } else if (!args.plan.ok || args.summaryError) {
    aviso = args.summaryError ?? (!args.plan.ok ? args.plan.error : "Completa el arreglo del primer material.");
  } else {
    planillas += args.plan.pallets.length + (args.plan.ok ? args.plan.riders.length : 0);
    casilleros += args.plan.pallets.length;
    for (const id of args.placed) ocupar(id);
    totales.set(args.measure, (totales.get(args.measure) ?? 0) + args.plan.totalKg);
    if (!args.locationsReady) {
      aviso = aviso ?? (args.plan.ok && args.plan.rider && args.placed.length === args.plan.pallets.length
        ? "Falta elegir dónde se guarda el sobrante."
        : "Falta un casillero para cada paleta.");
    }
    const mala = ubicacionParcialInvalida(args.placed, inicioArregloParcial(args.plan) ?? args.placed.length);
    if (mala) aviso = aviso ?? avisoUbicacionParcial(mala);
  }
  for (const material of args.materiales) {
    const product = args.productos.find((item) => item.id === material.productId);
    const medida = product?.measure ?? "kg";
    const empaque = product?.packaging === true;
    const nombre = product?.code ?? "Material";
    if (material.lotId.trim().length < 2) aviso = aviso ?? `Indica el lote de ${nombre}.`;
    if (!(empaque && material.sinVencimiento) && material.expiresAt === "") aviso = aviso ?? `Falta el vencimiento de ${nombre}.`;
    if (material.expiresAt !== "" && material.expiresAt < args.receivedAt) aviso = aviso ?? `El vencimiento de ${nombre} es anterior a la recepción.`;
    if (material.donde === "misma") {
      if (material.arreglos.length === 0) aviso = aviso ?? `Agrega el arreglo de ${nombre}.`;
      for (const arreglo of material.arreglos) {
        const linea = describirArreglo(arreglo, medida, empaque);
        if (!linea) {
          aviso = aviso ?? `Completa el arreglo de ${nombre}.`;
          continue;
        }
        lineas.push({ key: `${material.key}-${arreglo.key}`, texto: `${nombre} · ${linea.texto}`, aviso: linea.aviso });
        planillas += 1;
        bultos += linea.bultos;
        totales.set(linea.medida, (totales.get(linea.medida) ?? 0) + linea.total);
        if (linea.aviso) aviso = aviso ?? linea.aviso;
      }
      continue;
    }
    const plan = planDeMaterial(material, product);
    const escrito = toNumber(material.totalKg);
    if (!plan.ok) {
      aviso = aviso ?? plan.error;
      continue;
    }
    if (escrito == null) aviso = aviso ?? (medida === "m" ? `Indica los metros totales de ${nombre}.` : medida === "u" ? `Indica las unidades totales de ${nombre}.` : `Indica los kilos totales de ${nombre}.`);
    else if (!sameWeight(plan.totalKg, escrito)) aviso = aviso ?? weightGapMessage(plan.totalKg, escrito, medida);
    planillas += plan.pallets.length + plan.riders.length;
    casilleros += plan.pallets.length;
    totales.set(medida, (totales.get(medida) ?? 0) + plan.totalKg);
    if (material.locations.length !== plan.pallets.length) aviso = aviso ?? `Falta un casillero para cada paleta de ${nombre}.`;
    else if (plan.riders.length > 0) {
      if (!empaque) aviso = aviso ?? "Solo el material de empaque puede registrar un sobrante sin paleta.";
      else {
        const propias = material.locations;
        const opciones = opcionesSobrante(propias, otrasDe(args.placed, args.materiales, material.key), args.occupied);
        const pendiente = (material.exceptions ?? []).some((row) => row.count === "0" && destinoResuelto(row.ubicacion || material.riderLocation, opciones, propias) === "");
        if (pendiente) aviso = aviso ?? `Falta elegir dónde se guarda el sobrante de ${nombre}.`;
      }
    }
    const mala = ubicacionParcialInvalida(material.locations, inicioArregloParcial(plan) ?? material.locations.length);
    if (mala) aviso = aviso ?? avisoUbicacionParcial(mala);
    for (const id of material.locations) ocupar(id);
    lineas.push({
      key: `propia-${material.key}`,
      texto: `${nombre} · ${formatInt(plan.pallets.length)} ${plan.pallets.length === 1 ? "paleta" : "paletas"}${plan.riders.length === 1 ? " · sobrante sin paleta" : plan.riders.length > 1 ? ` · ${formatInt(plan.riders.length)} sobrantes sin paleta` : ""} · ${medida === "u" ? formatInt(plan.totalKg) : plan.totalKg} ${medida === "kg" ? "kg" : medida === "m" ? "m" : "unidades"}`,
      aviso: null,
    });
  }
  const soloMisma = args.arreglosEnPaleta.length > 0 && args.materiales.every((item) => item.donde === "misma");
  const etiquetas = 1 + args.materiales.length;
  const cuenta = (cantidad: number, uno: string, varios: string) => `${formatInt(cantidad)} ${cantidad === 1 ? uno : varios}`;
  const totalesTexto = [...totales.entries()].map(([medida, total]) => (medida === "u" ? cuenta(total, "unidad", "unidades") : medida === "m" ? `${total} m` : `${total} kg`)).join(" · ");
  const resumen = soloMisma
    ? `${cuenta(etiquetas, "etiqueta", "etiquetas")} · ${cuenta(planillas, "planilla", "planillas")} · ${cuenta(bultos, "bulto", "bultos")} · 1 paleta · 1 casillero${totalesTexto ? ` · ${totalesTexto}` : ""}`
    : `${cuenta(etiquetas, "material", "materiales")} · ${cuenta(planillas, "planilla", "planillas")} · ${cuenta(casilleros, "casillero", "casilleros")}${totalesTexto ? ` · ${totalesTexto}` : ""}`;
  const ok = aviso == null && planillas > 0 && (args.materiales.length > 0 || args.arreglosEnPaleta.length >= 2);
  return { ok, resumen, aviso, lineas, planillas };
}

function payloadRecepcion(args: {
  supplierId: string;
  receivedAt: string;
  productId: string;
  lotId: string;
  lotesReales: string[];
  expiresAt: string;
  totalKg: number | null;
  palletCount: number | null;
  unitsPerPallet: number | null;
  weightPerUnit: number | null;
  exceptions: { count: string; units: string; kg: string; ubicacion?: string }[];
  locations: string[];
  riderLocation: string;
  arreglosEnPaleta: ArregloBorrador[];
  materiales: MaterialRecepcion[];
  products: Product[];
  occupied: string[];
}) {
  const enLineas = args.arreglosEnPaleta.length > 0;
  const hostProduct = args.products.find((item) => item.id === args.productId);
  return {
    supplierId: args.supplierId,
    receivedAt: args.receivedAt,
    host: {
      productId: args.productId,
      lotId: args.lotId.trim().toUpperCase(),
      lotesReales: args.lotesReales.map((item) => item.trim().toUpperCase()).filter(Boolean),
      expiresAt: args.expiresAt,
      totalKg: args.totalKg,
      palletCount: enLineas ? null : args.palletCount,
      unitsPerPallet: enLineas ? null : args.unitsPerPallet,
      weightPerUnit: enLineas ? null : args.weightPerUnit,
      exceptions: enLineas
        ? []
        : args.exceptions.flatMap((row) => {
            const count = toNumber(row.count);
            const units = toNumber(row.units);
            const weightPerUnit = toNumber(row.kg);
            if (count == null || units == null || weightPerUnit == null) return [];
            const location = count === 0 ? destinoResuelto(row.ubicacion || args.riderLocation, opcionesSobrante(args.locations, [], args.occupied), args.locations) : "";
            return [{ count, units, weightPerUnit, location: location || null }];
          }),
      locations: args.locations,
      riderLocation: args.riderLocation || null,
      arreglos: enLineas ? args.arreglosEnPaleta.map((arreglo) => arregloNumero(arreglo, hostProduct)) : [],
    },
    materiales: args.materiales.map((material) => {
      const product = args.products.find((item) => item.id === material.productId);
      const empaque = product?.packaging === true;
      const plan = material.donde === "propia" ? planDeMaterial(material, product) : null;
      const opcionesMaterial = opcionesSobrante(material.locations, otrasDe(args.locations, args.materiales, material.key), args.occupied);
      const ceros = (material.exceptions ?? []).filter((row) => toNumber(row.count) === 0);
      const primero = ceros.map((row) => destinoResuelto(row.ubicacion || material.riderLocation, opcionesMaterial, material.locations)).find((id) => id !== "") ?? "";
      const share = plan?.ok && plan.riders.length > 0 ? primero : "";
      return {
        productId: material.productId,
        lotId: material.lotId.trim().toUpperCase(),
        lotesReales: (material.lotesReales ?? []).map((item) => item.trim().toUpperCase()).filter(Boolean),
        expiresAt: empaque && material.sinVencimiento ? "N/A" : material.expiresAt,
        donde: material.donde,
        totalKg: toNumber(material.totalKg),
        palletCount: toNumber(material.palletCount),
        unitsPerPallet: toNumber(material.unitsPerPallet),
        weightPerUnit: toNumber(material.kgEach),
        exceptions: (material.exceptions ?? []).flatMap((row) => {
          const count = toNumber(row.count);
          const units = toNumber(row.units);
          const weightPerUnit = toNumber(row.kg);
          if (count == null || units == null || weightPerUnit == null) return [];
          const location = count === 0 ? destinoResuelto(row.ubicacion || material.riderLocation, opcionesMaterial, material.locations) : "";
          return [{ count, units, weightPerUnit, location: location || null }];
        }),
        locations: material.donde === "propia" ? material.locations : [],
        riderLocation: share || null,
        arreglos: material.donde === "misma" ? material.arreglos.map((arreglo) => arregloNumero(arreglo, product)) : [],
      };
    }),
  };
}

function arregloNumero(arreglo: ArregloBorrador, product: Product | undefined) {
  const medida = product?.measure ?? "kg";
  const empaque = product?.packaging === true;
  return {
    paquetes: entero(arreglo.paquetes) ?? 0,
    rollos: !empaque && medida === "kg" ? 1 : entero(arreglo.rollos) ?? 0,
    cada: decimal(arreglo.cada) ?? 0,
    total: arreglo.total.trim() === "" ? null : decimal(arreglo.total),
    confirmar: arreglo.confirmar,
  };
}

function EditorArreglos({
  medida,
  empaque,
  conPaquetes = true,
  arreglos,
  onChange,
}: {
  medida: Measure;
  empaque: boolean;
  conPaquetes?: boolean;
  arreglos: ArregloBorrador[];
  onChange: (rows: ArregloBorrador[]) => void;
}) {
  const kilos = !empaque && medida === "kg";
  const soloBultos = !kilos && !conPaquetes;
  const suma = arreglos.reduce((total, arreglo) => {
    const linea = describirArreglo({ ...arreglo, total: "", confirmar: false }, medida, empaque);
    return linea ? total + linea.total : total;
  }, 0);
  const unidad = medida === "u" ? "unidades" : medida === "m" ? "m" : "kg";
  return (
    <div className="mt-3 grid gap-3">
      {kilos || soloBultos ? null : <p className="text-sm leading-6 text-stone-600">Si el bulto llegó sin paquete, deja Paquetes vacío.</p>}
      {arreglos.map((arreglo) => (
        <div key={arreglo.key} className={`grid gap-2 sm:items-end ${soloBultos ? "sm:grid-cols-[1fr_1fr_auto]" : "sm:grid-cols-[1fr_1fr_1fr_auto]"}`}>
          {soloBultos ? null : (
            <label className="block text-sm font-medium">
              {kilos ? "Sacos" : "Paquetes"}
              <input className="field" inputMode="numeric" placeholder={kilos ? undefined : "opcional"} value={arreglo.paquetes} onChange={(event) => onChange(arreglos.map((item) => (item.key === arreglo.key ? { ...item, paquetes: event.target.value } : item)))} />
            </label>
          )}
          {kilos ? null : (
            <label className="block text-sm font-medium">
              {arreglo.paquetes.trim() === "" ? "Bultos" : "Bultos por paquete"}
              <input className="field" inputMode="numeric" value={arreglo.rollos} onChange={(event) => onChange(arreglos.map((item) => (item.key === arreglo.key ? { ...item, rollos: event.target.value } : item)))} />
            </label>
          )}
          <label className="block text-sm font-medium">
            {kilos ? "Kilos por saco" : medida === "m" ? "Metros por bulto" : "Unidades por bulto"}
            <input className="field" inputMode="decimal" value={arreglo.cada} onChange={(event) => onChange(arreglos.map((item) => (item.key === arreglo.key ? { ...item, cada: event.target.value } : item)))} />
          </label>
          {arreglos.length > 1 ? (
            <button className="btn-quiet" type="button" onClick={() => onChange(arreglos.filter((item) => item.key !== arreglo.key))}>
              Quitar
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
      <p className="rounded-md bg-paper px-3 py-2 text-sm font-semibold">
        Total del material: {suma > 0 ? (medida === "u" ? formatInt(suma) : suma) : "—"} {suma > 0 ? unidad : ""}
      </p>
    </div>
  );
}

function LotesReales({
  values,
  onChange,
  named,
}: {
  values: string[];
  onChange: (rows: string[]) => void;
  named?: boolean;
}) {
  const filas = values.length ? values.slice(0, 12) : [""];
  return (
    <div className="grid gap-2">
      {filas.map((value, index) => (
        <label key={index} className="block text-sm font-medium">
          {index === 0 ? "Lote Real" : "Otro lote real"}
          <span className="mt-1 flex items-center gap-2">
            <input
              className="field font-mono uppercase"
              name={named ? "loteReal" : undefined}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              placeholder="Opcional"
              value={value}
              onChange={(event) => onChange(filas.map((item, itemIndex) => (itemIndex === index ? event.target.value.toUpperCase() : item)))}
            />
            {filas.length > 1 ? (
              <button className="btn-quiet shrink-0" type="button" onClick={() => onChange(filas.filter((_, itemIndex) => itemIndex !== index))}>
                Quitar
              </button>
            ) : null}
          </span>
        </label>
      ))}
      {filas.length < 12 ? (
        <button className="btn-quiet justify-self-start" type="button" onClick={() => onChange([...filas, ""])}>
          Otro lote real
        </button>
      ) : null}
    </div>
  );
}
