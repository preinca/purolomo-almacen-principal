import { PASILLO, parseLocation } from "./warehouse";

export function lotQrPayload(lotId: string, locationId: string, pallet?: number | null) {
  const base = `${lotId.trim().toUpperCase()}|${locationId.trim().toUpperCase()}`;
  if (pallet == null || pallet <= 0) return base;
  return `${base}|${String(pallet).padStart(2, "0")}`;
}

export function parseLotQr(raw: string) {
  const text = raw.trim().toUpperCase();
  if (!text) throw new Error("El QR está vacío.");
  const parts = text.split("|").map((part) => part.trim());
  if (parts.length === 1 && parts[0]) return { lotId: parts[0], locationId: null as string | null, pallet: null as number | null };
  if ((parts.length === 2 || parts.length === 3) && parts[0] && parts[1]) {
    if (parts[1] !== PASILLO && !parseLocation(parts[1])) throw new Error("La ubicación del QR no existe en el mapa.");
    let pallet: number | null = null;
    if (parts.length === 3) {
      if (!/^\d{1,4}$/.test(parts[2]) || Number(parts[2]) <= 0) throw new Error("El QR no indica una paleta válida.");
      pallet = Number(parts[2]);
    }
    return { lotId: parts[0], locationId: parts[1], pallet };
  }
  throw new Error("El QR no tiene el formato del lote y su ubicación.");
}
