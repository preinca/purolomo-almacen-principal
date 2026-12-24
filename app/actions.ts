"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { esDestino } from "@/lib/destinos";
import { StoreError, blockSlots as blockSlotsInStore, buscarEtiquetas as buscarEtiquetasEnStore, contextoOrdenPasillo, createProduct as createProductInStore, createSupplier as createSupplierInStore, decideExit, deleteProduct as deleteProductInStore, deleteSupplier as deleteSupplierInStore, editarRecepcionConMateriales as editarRecepcionConMaterialesEnStore, eliminarLote as eliminarLoteEnStore, liberarLote as liberarLoteEnStore, movePallet as movePalletInStore, ordenarDesdePasillo, previewQrDispatch as previewQrDispatchInStore, receive, recibirConMateriales as recibirConMaterialesEnStore, recibirGrupo as recibirGrupoEnStore, registrarImpresion as registrarImpresionEnStore, relocate as relocateInStore, requestExit, requestExitByQr, unblockSlots as unblockSlotsInStore, updateSupplier as updateSupplierInStore } from "@/lib/store";
import type { ExitDestination, Level, LocationMode } from "@/lib/types";
import { exigirRango, exigirSesion } from "@/lib/usuarios";

export type ActionState = { error: string } | { saved: true; allergen: boolean; packaging?: boolean; lotId?: string; planillas?: { lotId: string; locationId: string; pallet: number | null; loteVisible?: string }[]; lineas?: { lotId: string; lote: string; codigo: string; nombre: string; hojas: number }[] } | null;
export type TrayState = { error: string } | { saved: true; message: string; partialLabelId?: string } | null;
export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

function str(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function int(formData: FormData, key: string) {
  const value = str(formData, key);
  if (!/^\d+$/.test(value)) return null;
  return Number(value);
}

function num(formData: FormData, key: string) {
  const value = str(formData, key).replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isLevel(value: string): value is Level {
  return value === "A" || value === "B" || value === "C" || value === "D";
}

function refresh() {
  revalidatePath("/", "layout");
}

function fieldList(formData: FormData, key: string) {
  return formData.getAll(key).map((value) => (typeof value === "string" ? value.trim() : ""));
}

function numeroRecepcion(formData: FormData): { error: string } | { numero: string } {
  const numero = str(formData, "numeroRecepcion");
  if (!numero) return { error: "Indica el número de recepción." };
  if (!/^\d{6}$/.test(numero)) return { error: "El número de recepción tiene que tener 6 dígitos." };
  return { numero };
}

export async function receiveLot(_: ActionState, formData: FormData): Promise<ActionState> {
  await exigirRango(["administrador"]);
  const recepcion = numeroRecepcion(formData);
  if ("error" in recepcion) return recepcion;
  const totalKg = num(formData, "totalKg");
  const palletCount = int(formData, "palletCount");
  const unitsPerPallet = int(formData, "unitsPerPallet");
  const weightPerUnit = num(formData, "kgPerUnit");
  const mode = str(formData, "mode");
  if (totalKg == null || palletCount == null || unitsPerPallet == null || weightPerUnit == null) {
    return { error: "Revisa el total y el arreglo de paletas." };
  }
  if (mode !== "auto" && mode !== "manual" && mode !== "pasillo" && mode !== "slots") return { error: "No se indicó la ubicación." };
  const counts = fieldList(formData, "exCount");
  const units = fieldList(formData, "exUnits");
  const kilos = fieldList(formData, "exKg");
  const lugares = fieldList(formData, "exLocation");
  if (counts.length !== units.length || counts.length !== kilos.length) return { error: "Revisa las paletas con otro arreglo." };
  if (lugares.length !== 0 && lugares.length !== counts.length) return { error: "Revisa las paletas con otro arreglo." };
  const exceptions: { count: number; units: number; weightPerUnit: number; location?: string | null }[] = [];
  for (let index = 0; index < counts.length; index += 1) {
    if (!/^\d+$/.test(counts[index]) || !/^\d+$/.test(units[index])) return { error: "Completa el arreglo de las paletas distintas." };
    const kg = Number(kilos[index].replace(",", "."));
    if (!Number.isFinite(kg)) return { error: "Completa el arreglo de las paletas distintas." };
    exceptions.push({ count: Number(counts[index]), units: Number(units[index]), weightPerUnit: kg, location: lugares[index] || null });
  }
  let rack: number | null = null;
  let level: Level | null = null;
  let depth: number | null = null;
  let locations: string[] | null = null;
  if (mode === "manual") {
    rack = int(formData, "rack");
    const levelRaw = str(formData, "level");
    depth = int(formData, "depth");
    if (rack == null || depth == null || !isLevel(levelRaw)) return { error: "Completa rack, nivel y profundidad." };
    level = levelRaw;
  }
  if (mode === "slots") {
    locations = fieldList(formData, "locationId").map((value) => value.toUpperCase()).filter((value) => value.length > 0);
    if (locations.length === 0) return { error: "Elige un casillero para cada paleta." };
  }
  if (!str(formData, "supplierId")) return { error: "Elige el proveedor." };
  const lotIdInput = str(formData, "lotId");
  if (!lotIdInput) return { error: "Indica el lote asignado." };
  let lotId = "";
  try {
    const created = await receive({
      lotId: lotIdInput,
      productId: str(formData, "productId"),
      totalKg,
      palletCount,
      unitsPerPallet,
      weightPerUnit,
      exceptions,
      receivedAt: str(formData, "receivedAt"),
      expiresAt: str(formData, "expiresAt"),
      documentRef: "",
      supplierId: str(formData, "supplierId"),
      mode: mode as LocationMode,
      rack,
      level,
      depth,
      locations,
      riderLocation: str(formData, "riderLocation") || null,
      reemplaza: str(formData, "reemplaza") || null,
      lotesReales: fieldList(formData, "loteReal"),
      numeroRecepcion: recepcion.numero,
    });
    lotId = created.lotId;
  } catch (error) {
    if (error instanceof StoreError) return { error: error.message };
    throw error;
  }
  return { saved: true, allergen: false, lotId };
}

export async function recibirGrupo(_: ActionState, formData: FormData): Promise<ActionState> {
  await exigirRango(["administrador"]);
  let datos: unknown;
  try {
    datos = JSON.parse(str(formData, "grupo"));
  } catch {
    return { error: "No se pudo leer la recepción." };
  }
  if (!datos || typeof datos !== "object") return { error: "No se pudo leer la recepción." };
  const fila = datos as { modo?: unknown; supplierId?: unknown; receivedAt?: unknown; locationId?: unknown; etiquetas?: unknown };
  if (fila.modo !== "empaque" && fila.modo !== "materias") return { error: "No se indicó el tipo de recepción." };
  if (typeof fila.supplierId !== "string" || typeof fila.receivedAt !== "string") return { error: "Completa el proveedor y la fecha." };
  if (!Array.isArray(fila.etiquetas)) return { error: "Agrega los materiales de la recepción." };
  const etiquetas = [];
  for (const item of fila.etiquetas) {
    if (!item || typeof item !== "object") return { error: "Revisa las líneas de la recepción." };
    const etiqueta = item as { productId?: unknown; lotId?: unknown; expiresAt?: unknown; locationId?: unknown; arreglos?: unknown };
    if (typeof etiqueta.productId !== "string" || typeof etiqueta.lotId !== "string" || typeof etiqueta.expiresAt !== "string") {
      return { error: "Completa el material, el lote y el vencimiento." };
    }
    if (!Array.isArray(etiqueta.arreglos) || etiqueta.arreglos.length === 0) return { error: "Cada material necesita su arreglo." };
    const arreglos = [];
    for (const raw of etiqueta.arreglos) {
      if (!raw || typeof raw !== "object") return { error: "Revisa el arreglo." };
      const arreglo = raw as { paquetes?: unknown; rollos?: unknown; cada?: unknown; total?: unknown; confirmar?: unknown };
      if (typeof arreglo.paquetes !== "number" || typeof arreglo.rollos !== "number" || typeof arreglo.cada !== "number") {
        return { error: "Revisa las cantidades del arreglo." };
      }
      const total = arreglo.total == null || arreglo.total === "" ? null : Number(arreglo.total);
      if (total != null && !Number.isFinite(total)) return { error: "Revisa el total escrito del arreglo." };
      arreglos.push({
        paquetes: arreglo.paquetes,
        rollos: arreglo.rollos,
        cada: arreglo.cada,
        total,
        confirmar: arreglo.confirmar === true,
      });
    }
    etiquetas.push({
      productId: etiqueta.productId,
      lotId: etiqueta.lotId,
      expiresAt: etiqueta.expiresAt,
      locationId: typeof etiqueta.locationId === "string" ? etiqueta.locationId : undefined,
      arreglos,
    });
  }
  try {
    const created = await recibirGrupoEnStore({
      modo: fila.modo,
      supplierId: fila.supplierId,
      receivedAt: fila.receivedAt,
      locationId: typeof fila.locationId === "string" ? fila.locationId : undefined,
      etiquetas,
    });
    refresh();
    return { saved: true, allergen: created.allergen, lotId: created.lotIds[0], planillas: created.planillas };
  } catch (error) {
    if (error instanceof StoreError) return { error: error.message };
    throw error;
  }
}

export async function recibirConMateriales(_: ActionState, formData: FormData): Promise<ActionState> {
  await exigirRango(["administrador"]);
  const recepcion = numeroRecepcion(formData);
  if ("error" in recepcion) return recepcion;
  let datos: unknown;
  try {
    datos = JSON.parse(str(formData, "recepcion"));
  } catch {
    return { error: "No se pudo leer la recepción." };
  }
  if (!datos || typeof datos !== "object") return { error: "No se pudo leer la recepción." };
  const fila = datos as { supplierId?: unknown; receivedAt?: unknown; host?: unknown; materiales?: unknown };
  if (typeof fila.supplierId !== "string" || typeof fila.receivedAt !== "string") return { error: "Completa el proveedor y la fecha." };
  if (!fila.host || typeof fila.host !== "object") return { error: "Completa el primer material." };
  const host = leerMaterial(fila.host, true);
  if ("error" in host) return host;
  if (!Array.isArray(fila.materiales)) return { error: "Revisa los materiales de la recepción." };
  const materiales = [];
  for (const item of fila.materiales) {
    const material = leerMaterial(item, false);
    if ("error" in material) return material;
    materiales.push(material);
  }
  const reemplaza = str(formData, "reemplaza");
  try {
    if (reemplaza) {
      if (host.totalKg == null || host.palletCount == null || host.unitsPerPallet == null || host.weightPerUnit == null) {
        return { error: "Revisa el total y el arreglo de paletas." };
      }
      const editado = await editarRecepcionConMaterialesEnStore({
        host: {
          lotId: host.lotId,
          productId: host.productId,
          totalKg: host.totalKg,
          palletCount: host.palletCount,
          unitsPerPallet: host.unitsPerPallet,
          weightPerUnit: host.weightPerUnit,
          exceptions: host.exceptions,
          receivedAt: fila.receivedAt,
          expiresAt: host.expiresAt,
          documentRef: "",
          supplierId: fila.supplierId,
          mode: "slots",
          rack: null,
          level: null,
          depth: null,
          locations: host.locations,
          riderLocation: host.riderLocation,
          reemplaza,
          lotesReales: host.lotesReales,
          numeroRecepcion: recepcion.numero,
        },
        materiales,
      });
      refresh();
      return { saved: true, allergen: editado.allergen, lotId: editado.lotIds[0], planillas: editado.planillas, lineas: editado.lineas };
    }
    const created = await recibirConMaterialesEnStore({
      supplierId: fila.supplierId,
      receivedAt: fila.receivedAt,
      numeroRecepcion: recepcion.numero,
      host,
      materiales,
    });
    refresh();
    return { saved: true, allergen: created.allergen, lotId: created.lotIds[0], planillas: created.planillas, lineas: created.lineas };
  } catch (error) {
    if (error instanceof StoreError) return { error: error.message };
    throw error;
  }
}

function leerArreglos(raw: unknown) {
  if (!Array.isArray(raw)) return { error: "Revisa el arreglo." } as const;
  const arreglos = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return { error: "Revisa el arreglo." } as const;
    const arreglo = item as { paquetes?: unknown; rollos?: unknown; cada?: unknown; total?: unknown; confirmar?: unknown };
    if (typeof arreglo.paquetes !== "number" || typeof arreglo.rollos !== "number" || typeof arreglo.cada !== "number") {
      return { error: "Revisa las cantidades del arreglo." } as const;
    }
    const total = arreglo.total == null || arreglo.total === "" ? null : Number(arreglo.total);
    if (total != null && !Number.isFinite(total)) return { error: "Revisa el total escrito del arreglo." } as const;
    arreglos.push({ paquetes: arreglo.paquetes, rollos: arreglo.rollos, cada: arreglo.cada, total, confirmar: arreglo.confirmar === true });
  }
  return arreglos;
}

function leerExcepciones(raw: unknown) {
  const exceptions: { count: number; units: number; weightPerUnit: number; location?: string | null }[] = [];
  if (!Array.isArray(raw)) return exceptions;
  for (const item of raw) {
    if (!item || typeof item !== "object") return { error: "Revisa las paletas con otro arreglo." } as const;
    const row = item as { count?: unknown; units?: unknown; weightPerUnit?: unknown; location?: unknown };
    if (typeof row.count !== "number" || typeof row.units !== "number" || typeof row.weightPerUnit !== "number") {
      return { error: "Revisa las paletas con otro arreglo." } as const;
    }
    exceptions.push({
      count: row.count,
      units: row.units,
      weightPerUnit: row.weightPerUnit,
      location: typeof row.location === "string" && row.location ? row.location : null,
    });
  }
  return exceptions;
}

function leerMaterial(raw: unknown, host: true): { productId: string; lotId: string; lotesReales: string[]; expiresAt: string; totalKg: number | null; palletCount: number | null; unitsPerPallet: number | null; weightPerUnit: number | null; exceptions: { count: number; units: number; weightPerUnit: number }[]; locations: string[]; riderLocation: string | null; arreglos: { paquetes: number; rollos: number; cada: number; total: number | null; confirmar: boolean }[] } | { error: string };
function leerMaterial(raw: unknown, host: false): { productId: string; lotId: string; lotesReales: string[]; expiresAt: string; donde: "propia" | "misma"; totalKg: number | null; palletCount: number | null; unitsPerPallet: number | null; weightPerUnit: number | null; exceptions: { count: number; units: number; weightPerUnit: number }[]; locations: string[]; riderLocation: string | null; arreglos: { paquetes: number; rollos: number; cada: number; total: number | null; confirmar: boolean }[] } | { error: string };
function leerMaterial(raw: unknown, host: boolean) {
  if (!raw || typeof raw !== "object") return { error: "Revisa las líneas de la recepción." };
  const fila = raw as Record<string, unknown>;
  if (typeof fila.productId !== "string" || typeof fila.lotId !== "string" || typeof fila.expiresAt !== "string") {
    return { error: "Completa el material, el lote y el vencimiento." };
  }
  const arreglos = leerArreglos(fila.arreglos ?? []);
  if ("error" in arreglos) return arreglos;
  const locations = Array.isArray(fila.locations) ? fila.locations.filter((id): id is string => typeof id === "string") : [];
  const lotesReales = Array.isArray(fila.lotesReales)
    ? fila.lotesReales.filter((item): item is string => typeof item === "string")
    : typeof fila.loteReal === "string"
      ? [fila.loteReal]
      : [];
  const numero = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const exceptions = leerExcepciones(fila.exceptions);
  if ("error" in exceptions) return exceptions;
  if (host) {
    return {
      productId: fila.productId,
      lotId: fila.lotId,
      lotesReales,
      expiresAt: fila.expiresAt,
      totalKg: numero(fila.totalKg),
      palletCount: numero(fila.palletCount),
      unitsPerPallet: numero(fila.unitsPerPallet),
      weightPerUnit: numero(fila.weightPerUnit),
      exceptions,
      locations,
      riderLocation: typeof fila.riderLocation === "string" && fila.riderLocation ? fila.riderLocation : null,
      arreglos,
    };
  }
  if (fila.donde !== "propia" && fila.donde !== "misma") return { error: "Indica si el material va en su paleta o en la misma." };
  return {
    productId: fila.productId,
    lotId: fila.lotId,
    lotesReales,
    expiresAt: fila.expiresAt,
    donde: fila.donde,
    totalKg: numero(fila.totalKg),
    palletCount: numero(fila.palletCount),
    exceptions,
    unitsPerPallet: numero(fila.unitsPerPallet),
    weightPerUnit: numero(fila.weightPerUnit),
    locations,
    riderLocation: typeof fila.riderLocation === "string" && fila.riderLocation ? fila.riderLocation : null,
    arreglos,
  };
}

export async function createProduct(_state: ActionState, formData: FormData): Promise<ActionState> {
  await exigirRango(["administrador"]);
  try {
    const packaging = formData.get("packaging") === "on";
    const packagingMeasureRaw = str(formData, "packagingMeasure");
    if (packaging && packagingMeasureRaw !== "m" && packagingMeasureRaw !== "u") {
      return { error: "Indica si el material de empaque se recibe en metros o en unidades." };
    }
    const product = await createProductInStore({
      code: str(formData, "code"),
      name: str(formData, "name"),
      unit: str(formData, "unit"),
      allergen: formData.get("allergen") === "on",
      packaging,
      packagingMeasure: packaging ? (packagingMeasureRaw as "m" | "u") : undefined,
    });
    revalidatePath("/productos");
    return { saved: true, allergen: product.allergen === true, packaging: product.packaging === true };
  } catch (error) {
    if (error instanceof StoreError) return { error: error.message };
    return { error: "No se pudo guardar el producto. Inténtalo de nuevo." };
  }
}

export async function eliminarProducto(formData: FormData) {
  await exigirRango(["administrador"]);
  let message = "";
  try {
    await deleteProductInStore(str(formData, "productId"));
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  revalidatePath("/productos");
  redirect(message ? `/productos?error=${encodeURIComponent(message)}` : "/productos?ok=eliminado");
}

export async function crearProveedor(formData: FormData) {
  await exigirRango(["administrador"]);
  let message = "";
  try {
    await createSupplierInStore({ name: str(formData, "name") });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  revalidatePath("/productos");
  revalidatePath("/recepcion");
  redirect(message ? `/productos?error=${encodeURIComponent(message)}` : "/productos?ok=proveedor");
}

export async function guardarProveedor(formData: FormData) {
  await exigirRango(["administrador"]);
  let message = "";
  try {
    await updateSupplierInStore({ id: str(formData, "supplierId"), name: str(formData, "name") });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  revalidatePath("/productos");
  revalidatePath("/recepcion");
  redirect(message ? `/productos?error=${encodeURIComponent(message)}` : "/productos?ok=proveedor");
}

export async function eliminarProveedor(formData: FormData) {
  await exigirRango(["administrador"]);
  let message = "";
  try {
    await deleteSupplierInStore(str(formData, "supplierId"));
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  revalidatePath("/productos");
  revalidatePath("/recepcion");
  redirect(message ? `/productos?error=${encodeURIComponent(message)}` : "/productos?ok=proveedor-eliminado");
}

export async function previewQrDispatch(qr: string) {
  await exigirRango(["administrador", "pesador"]);
  try {
    return { ok: true as const, preview: await previewQrDispatchInStore(qr) };
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    return { ok: false as const, error: error.message };
  }
}

function destinoDe(formData: FormData): ExitDestination | null {
  const value = str(formData, "destino");
  return esDestino(value) ? value : null;
}

function errorCantidad(formData: FormData, destino: ExitDestination) {
  const medida = str(formData, "medida");
  const nombre = medida === "m" ? "metros" : medida === "u" ? "unidades" : "kilos";
  return destino === "descarte" ? `Indica los ${nombre} que se descartan.` : `Indica los ${nombre} que salen.`;
}

export async function dispatchStock(_state: TrayState, formData: FormData): Promise<TrayState> {
  const sesion = await exigirRango(["administrador", "pesador"]);
  const destino = destinoDe(formData);
  const cantidad = num(formData, "cantidad");
  if (!destino) return { error: "Elige el destino de la salida." };
  if (cantidad == null || !(cantidad > 0)) return { error: errorCantidad(formData, destino) };
  try {
    await requestExit({ stockId: str(formData, "stockId"), cantidad, qr: str(formData, "qr"), destination: destino, requestedBy: sesion.nombre, observation: str(formData, "observacion") });
    return { saved: true, message: "Quedó en la bandeja. La paleta sigue en su casillero hasta que Calidad la apruebe." };
  } catch (error) {
    return { error: error instanceof StoreError ? error.message : "No se pudo enviar a la bandeja. Inténtalo de nuevo." };
  }
}

export async function dispatchScanned(_state: TrayState, formData: FormData): Promise<TrayState> {
  const sesion = await exigirRango(["administrador", "pesador"]);
  const destino = destinoDe(formData);
  const cantidad = num(formData, "cantidad");
  if (!destino) return { error: "Elige el destino de la salida." };
  if (cantidad == null || !(cantidad > 0)) return { error: errorCantidad(formData, destino) };
  try {
    await requestExitByQr({ qr: str(formData, "qr"), cantidad, destination: destino, requestedBy: sesion.nombre, observation: str(formData, "observacion") });
    return { saved: true, message: "Quedó en la bandeja. La paleta sigue en su casillero hasta que Calidad la apruebe." };
  } catch (error) {
    return { error: error instanceof StoreError ? error.message : "No se pudo enviar a la bandeja. Inténtalo de nuevo." };
  }
}

export async function resolverSalida(_state: TrayState, formData: FormData): Promise<TrayState> {
  const sesion = await exigirRango(["calidad", "administrador"]);
  const id = str(formData, "id");
  const decision = str(formData, "decision");
  if (decision !== "aprobada" && decision !== "rechazada") return { error: "No se indicó si la salida se aprueba o se descarta." };
  try {
    const result = await decideExit({ id, decision, decidedBy: sesion.nombre });
    if (result.decision === "rechazada") {
      if (result.discardedUnits <= 0) return { saved: true, message: "La salida se rechazó. Esa paleta ya no tenía saldo, así que no se descontó nada." };
      return {
        saved: true,
        message: result.freed
          ? "La salida se rechazó. Quedó registrada como descarte y la ubicación se liberó."
          : "La salida se rechazó. Esas unidades quedaron registradas como descarte.",
      };
    }
    return {
      saved: true,
      message: result.partialLabelId ? "Salida aprobada. Imprime la planilla de lo que salió." : "Salida aprobada. La paleta ya salió del inventario.",
      partialLabelId: result.partialLabelId ?? undefined,
    };
  } catch (error) {
    return { error: error instanceof StoreError ? error.message : "No se pudo resolver la salida. Inténtalo de nuevo." };
  }
}

export async function prepararOrdenPasillo(lotId: string): Promise<{ ok: true; paletas: number; unavailable: string[] } | { ok: false; error: string }> {
  await exigirRango(["administrador", "pesador"]);
  try {
    const data = await contextoOrdenPasillo(lotId);
    return { ok: true, ...data };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function ordenarPasillo(lotId: string, locations: string[]): Promise<ActionResult> {
  const sesion = await exigirRango(["administrador", "pesador"]);
  try {
    const result = await ordenarDesdePasillo({ lotId, locations, actor: { nombre: sesion.nombre, rango: sesion.rango } });
    refresh();
    const movidas = result.moved === 1 ? "Se ordenó 1 paleta" : `Se ordenaron ${result.moved} paletas`;
    const quedan = result.left === 0 ? "" : result.left === 1 ? " Queda 1 en el pasillo." : ` Quedan ${result.left} en el pasillo.`;
    return { ok: true, message: `${movidas} del lote ${result.lotId}.${quedan}` };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function relocateStock(formData: FormData) {
  const sesion = await exigirRango(["administrador", "pesador"]);
  const lotId = str(formData, "lotId");
  const back = `/inventario/${encodeURIComponent(lotId)}`;
  const mode = str(formData, "mode") === "manual" ? "manual" : "auto";
  let rack: number | null = null;
  let level: Level | null = null;
  let depth: number | null = null;
  if (mode === "manual") {
    rack = int(formData, "rack");
    const levelRaw = str(formData, "level");
    depth = int(formData, "depth");
    if (rack == null || depth == null || !isLevel(levelRaw)) {
      redirect(`${back}?error=${encodeURIComponent("Completa rack, nivel y profundidad.")}`);
    }
    level = levelRaw;
  }
  let message = "";
  try {
    await relocateInStore({ stockId: str(formData, "stockId"), mode, rack, level, depth, actor: { nombre: sesion.nombre, rango: sesion.rango } });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  refresh();
  redirect(message ? `${back}?error=${encodeURIComponent(message)}` : `${back}?ok=reubicacion`);
}

export async function movePallet(formData: FormData) {
  const sesion = await exigirRango(["administrador", "pesador"]);
  const lotId = str(formData, "lotId");
  const back = `/inventario/${encodeURIComponent(lotId)}`;
  let message = "";
  try {
    await movePalletInStore({ stockId: str(formData, "stockId"), locationId: str(formData, "locationId"), observation: str(formData, "observacion"), intercambio: formData.get("intercambio") === "1", actor: { nombre: sesion.nombre, rango: sesion.rango } });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  refresh();
  redirect(message ? `${back}?error=${encodeURIComponent(message)}` : `${back}?ok=cambio`);
}

export async function eliminarLote(_: { error: string } | null, formData: FormData): Promise<{ error: string } | null> {
  const sesion = await exigirRango(["administrador"]);
  let visible = "";
  try {
    const result = await eliminarLoteEnStore({
      lotId: str(formData, "lotId"),
      confirmacion: str(formData, "confirmacion"),
      motivo: str(formData, "motivo"),
      actor: { nombre: sesion.nombre, rango: sesion.rango },
    });
    visible = result.loteVisible;
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    return { error: error.message };
  }
  refresh();
  redirect(`/inventario?eliminado=${encodeURIComponent(visible)}`);
}

export async function liberarLote(formData: FormData) {
  await exigirRango(["administrador"]);
  const lotId = str(formData, "lotId");
  let message = "";
  try {
    await liberarLoteEnStore(lotId);
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    message = error.message;
  }
  refresh();
  redirect(message ? `/retenidos?error=${encodeURIComponent(message)}` : `/retenidos?ok=${encodeURIComponent(lotId)}`);
}

export async function blockSlots(ids: string[], reason: string): Promise<ActionResult> {
  await exigirRango(["administrador"]);
  try {
    const result = await blockSlotsInStore(ids, reason);
    refresh();
    return { ok: true, message: result.count === 1 ? "Se bloqueó 1 ubicación." : `Se bloquearon ${result.count} ubicaciones.` };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function buscarEtiquetas(texto: string) {
  await exigirSesion();
  try {
    const resultado = await buscarEtiquetasEnStore(texto);
    return { ok: true as const, ...resultado };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false as const, error: error.message };
    if (error && typeof error === "object" && "code" in error && String(error.code) === "QUERY_TIMEOUT") {
      return { ok: false as const, error: "La búsqueda tardó demasiado. Inténtalo de nuevo." };
    }
    throw error;
  }
}

export async function registrarImpresion(input: { lotIds?: string[]; parcialId?: string }): Promise<ActionResult> {
  await exigirSesion();
  try {
    const count = await registrarImpresionEnStore(input);
    revalidatePath("/historial/impresiones");
    revalidatePath("/inventario/[id]", "page");
    return { ok: true, message: count === 1 ? "Se anotó 1 impresión." : `Se anotaron ${count} impresiones.` };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function unblockSlots(ids: string[]): Promise<ActionResult> {
  await exigirRango(["administrador"]);
  try {
    const result = await unblockSlotsInStore(ids);
    refresh();
    return { ok: true, message: result.count === 1 ? "Se habilitó 1 ubicación." : `Se habilitaron ${result.count} ubicaciones.` };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    throw error;
  }
}
