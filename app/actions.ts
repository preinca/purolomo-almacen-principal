"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { esDestino } from "@/lib/destinos";
import { StoreError, blockSlots as blockSlotsInStore, createProduct as createProductInStore, dispatchByQr, dispatchStock as dispatchStockInStore, movePallet as movePalletInStore, previewQrDispatch as previewQrDispatchInStore, receive, relocate as relocateInStore, unblockSlots as unblockSlotsInStore } from "@/lib/store";
import type { ExitDestination, Level, LocationMode } from "@/lib/types";
import { exigirRango } from "@/lib/usuarios";

export type ActionState = { error: string } | null;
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

export async function receiveLot(_: ActionState, formData: FormData): Promise<ActionState> {
  await exigirRango(["administrador", "recepcionista"]);
  const totalKg = num(formData, "totalKg");
  const palletCount = int(formData, "palletCount");
  const unitsPerPallet = int(formData, "unitsPerPallet");
  const weightPerUnit = num(formData, "kgPerUnit");
  const mode = str(formData, "mode");
  if (totalKg == null || palletCount == null || unitsPerPallet == null || weightPerUnit == null) {
    return { error: "Revisa los kilos totales y el arreglo de paletas." };
  }
  if (mode !== "auto" && mode !== "manual" && mode !== "pasillo" && mode !== "slots") return { error: "No se indicó la ubicación." };
  const counts = fieldList(formData, "exCount");
  const units = fieldList(formData, "exUnits");
  const kilos = fieldList(formData, "exKg");
  if (counts.length !== units.length || counts.length !== kilos.length) return { error: "Revisa las paletas con otro arreglo." };
  const exceptions: { count: number; units: number; weightPerUnit: number }[] = [];
  for (let index = 0; index < counts.length; index += 1) {
    if (!/^\d+$/.test(counts[index]) || !/^\d+$/.test(units[index])) return { error: "Completa el arreglo de las paletas distintas." };
    const kg = Number(kilos[index].replace(",", "."));
    if (!Number.isFinite(kg)) return { error: "Completa el arreglo de las paletas distintas." };
    exceptions.push({ count: Number(counts[index]), units: Number(units[index]), weightPerUnit: kg });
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
  let lotId = "";
  try {
    const created = await receive({
      productId: str(formData, "productId"),
      totalKg,
      palletCount,
      unitsPerPallet,
      weightPerUnit,
      exceptions,
      receivedAt: str(formData, "receivedAt"),
      expiresAt: str(formData, "expiresAt"),
      documentRef: str(formData, "documentRef"),
      mode: mode as LocationMode,
      rack,
      level,
      depth,
      locations,
    });
    lotId = created.lotId;
  } catch (error) {
    if (error instanceof StoreError) return { error: error.message };
    throw error;
  }
  refresh();
  redirect(`/inventario/${lotId}?ok=entrada`);
}

export async function createProduct(formData: FormData) {
  await exigirRango(["administrador"]);
  try {
    await createProductInStore({
      code: str(formData, "code"),
      name: str(formData, "name"),
      unit: str(formData, "unit"),
    });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    redirect(`/productos?error=${encodeURIComponent(error.message)}`);
  }
  refresh();
  redirect("/productos?ok=producto");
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

function salidaBack(destino: string, productId: string) {
  const params = new URLSearchParams();
  if (esDestino(destino)) params.set("destino", destino);
  if (productId && destino !== "descarte") params.set("producto", productId);
  const query = params.toString();
  return query ? `/salidas?${query}` : "/salidas";
}

function destinoDe(formData: FormData): ExitDestination | null {
  const value = str(formData, "destino");
  return esDestino(value) ? value : null;
}

function okDeSalida(destino: ExitDestination | null, freed: boolean, partialLabelId: string | null) {
  if (destino === "descarte") return freed ? "descarte-libre" : "descarte";
  if (partialLabelId) return "salida-parcial";
  return freed ? "salida-libre" : "salida";
}

export async function dispatchStock(formData: FormData) {
  await exigirRango(["administrador", "pesador"]);
  const productId = str(formData, "productId");
  const destino = destinoDe(formData);
  const back = salidaBack(destino ?? "", productId);
  const units = int(formData, "units");
  if (!destino) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Elige el destino de la salida.")}`);
  if (units == null) redirect(`${back}&error=${encodeURIComponent(destino === "descarte" ? "Indica cuántos sacos se descartan." : "Indica cuántos paquetes salen.")}`);
  try {
    const result = await dispatchStockInStore({ stockId: str(formData, "stockId"), units, qr: str(formData, "qr"), destination: destino });
    refresh();
    const etiqueta = result.partialLabelId ? `&etiqueta=${encodeURIComponent(result.partialLabelId)}` : "";
    redirect(`${back}&ok=${okDeSalida(destino, result.freed, result.partialLabelId)}${etiqueta}`);
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    redirect(`${back}&error=${encodeURIComponent(error.message)}`);
  }
}

export async function dispatchScanned(formData: FormData) {
  await exigirRango(["administrador", "pesador"]);
  const destino = destinoDe(formData);
  const back = salidaBack(destino ?? "", "");
  const qr = str(formData, "qr");
  const unitsText = str(formData, "units");
  const units = unitsText ? int(formData, "units") : null;
  if (!destino) redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Elige el destino de la salida.")}`);
  if (destino === "descarte" && units == null) redirect(`${back}&error=${encodeURIComponent("Indica cuántos sacos se descartan.")}`);
  if (unitsText && units == null) redirect(`${back}&error=${encodeURIComponent("Indica cuántas unidades salen.")}`);
  try {
    const result = await dispatchByQr({ qr, units, destination: destino });
    refresh();
    const params = new URLSearchParams();
    params.set("destino", destino);
    if (destino !== "descarte" && result.productId) params.set("producto", result.productId);
    if (result.partialLabelId) params.set("etiqueta", result.partialLabelId);
    params.set("ok", okDeSalida(destino, result.freed, result.partialLabelId));
    redirect(`/salidas?${params}`);
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    redirect(`${back}&error=${encodeURIComponent(error.message)}`);
  }
}

export async function relocateStock(formData: FormData) {
  await exigirRango(["administrador", "recepcionista"]);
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
  try {
    await relocateInStore({ stockId: str(formData, "stockId"), mode, rack, level, depth });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  }
  refresh();
  redirect(`${back}?ok=reubicacion`);
}

export async function movePallet(formData: FormData) {
  await exigirRango(["administrador"]);
  const lotId = str(formData, "lotId");
  const back = `/inventario/${encodeURIComponent(lotId)}`;
  try {
    await movePalletInStore({ stockId: str(formData, "stockId"), locationId: str(formData, "locationId") });
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  }
  refresh();
  redirect(`${back}?ok=cambio`);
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
