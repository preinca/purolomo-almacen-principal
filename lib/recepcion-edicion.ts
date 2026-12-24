import { sinVencimiento } from "./dates";
import { round3 } from "./warehouse";

export type ArregloBorrador = {
  key: number;
  paquetes: string;
  rollos: string;
  cada: string;
  total: string;
  confirmar: boolean;
};

export type MaterialRecepcion = {
  key: number;
  productId: string;
  lotId: string;
  lotesReales?: string[];
  expiresAt: string;
  sinVencimiento?: boolean;
  donde: "propia" | "misma";
  totalKg: string;
  palletCount: string;
  unitsPerPallet: string;
  kgEach: string;
  exceptions: { key: number; count: string; units: string; kg: string; ubicacion?: string }[];
  locations: string[];
  riderLocation?: string;
  arreglos: ArregloBorrador[];
};

export type BorradorRecepcion = {
  v: 1;
  productId: string;
  supplierId: string;
  totalKg: string;
  palletCount: string;
  unitsPerPallet: string;
  kgEach: string;
  exceptions: { key: number; count: string; units: string; kg: string; ubicacion?: string }[];
  nextKey: number;
  numeroRecepcion?: string;
  lotId: string;
  lotesReales?: string[];
  receivedAt: string;
  expiresAt: string;
  sinVencimiento?: boolean;
  locations: string[];
  riderLocation: string;
  materiales?: MaterialRecepcion[];
  arreglosEnPaleta?: ArregloBorrador[];
};

type Paleta = {
  units: number;
  weightPerUnit: number;
  pallet: number | null;
  shared?: boolean;
  locationId: string;
  weight: number;
};

function cantidad(value: number) {
  return String(round3(value));
}

export function borradorDeRecepcion(
  input: {
    lot: { id: string; productId: string; receivedAt: string; expiresAt: string; proveedor?: string; documentRef: string; lotesReales?: string[]; numerosRecepcion?: string[] };
    stocks: Paleta[];
  },
  suppliers: { id: string; name: string }[],
): BorradorRecepcion | null {
  const pallets = input.stocks
    .filter((stock) => stock.shared !== true)
    .sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0) || a.locationId.localeCompare(b.locationId));
  if (pallets.length === 0) return null;
  const groups = new Map<string, Paleta[]>();
  for (const pallet of pallets) {
    const key = `${pallet.units}|${round3(pallet.weightPerUnit)}`;
    const rows = groups.get(key) ?? [];
    rows.push(pallet);
    groups.set(key, rows);
  }
  let standardKey = "";
  let best = -1;
  for (const [key, rows] of groups) {
    if (rows.length > best) {
      best = rows.length;
      standardKey = key;
    }
  }
  const standard = groups.get(standardKey) ?? [];
  const ordered = [...standard];
  const exceptions: BorradorRecepcion["exceptions"] = [];
  let key = 1;
  for (const [groupKey, rows] of groups) {
    if (groupKey === standardKey) continue;
    const sample = rows[0];
    exceptions.push({ key, count: String(rows.length), units: String(sample.units), kg: cantidad(sample.weightPerUnit) });
    key += 1;
    ordered.push(...rows);
  }
  const sobrantes = input.stocks.filter((stock) => stock.shared === true);
  for (const sobrante of sobrantes) {
    exceptions.push({ key, count: "0", units: String(sobrante.units), kg: cantidad(sobrante.weightPerUnit), ubicacion: sobrante.locationId });
    key += 1;
  }
  const proveedor = (input.lot.proveedor || input.lot.documentRef).trim().toLowerCase();
  const supplier = suppliers.find((item) => item.name.trim().toLowerCase() === proveedor);
  const total = round3(ordered.reduce((sum, pallet) => sum + pallet.weight, 0) + sobrantes.reduce((sum, item) => sum + item.weight, 0));
  return {
    v: 1,
    productId: input.lot.productId,
    supplierId: supplier?.id ?? "",
    totalKg: cantidad(total),
    palletCount: String(standard.length),
    unitsPerPallet: String(standard[0]?.units ?? pallets[0].units),
    kgEach: cantidad(standard[0]?.weightPerUnit ?? pallets[0].weightPerUnit),
    exceptions,
    nextKey: key,
    numeroRecepcion: input.lot.numerosRecepcion?.at(-1) ?? "",
    lotId: input.lot.id,
    lotesReales: input.lot.lotesReales?.length ? input.lot.lotesReales : [""],
    receivedAt: input.lot.receivedAt,
    expiresAt: sinVencimiento(input.lot.expiresAt) ? "" : input.lot.expiresAt,
    sinVencimiento: sinVencimiento(input.lot.expiresAt),
    locations: ordered.map((pallet) => pallet.locationId),
    riderLocation: sobrantes[0]?.locationId ?? "",
  };
}