import { addDays, sinVencimiento } from "./dates";
import type { Capacity, FefoInput, Level, LotStatus } from "./types";

export const RACK_COUNT = 16;
export const LEVELS: Level[] = ["A", "B", "C", "D"];
export const DEPTH_COUNT = 42;
export const RACK_SLOTS = LEVELS.length * DEPTH_COUNT;
export const MAX_CAPACITY = RACK_COUNT * RACK_SLOTS;
export const PASILLO = "PASILLO";
export const PASILLO_COUNT = 9;
export const ALERT_DAYS = 30;

export function pasilloId(numero: number) {
  return `${PASILLO}-${numero}`;
}

export function parsePasillo(id: string) {
  if (id === PASILLO) return 0;
  const match = /^PASILLO-([1-9])$/.exec(id);
  if (!match) return null;
  const numero = Number(match[1]);
  if (numero < 1 || numero > PASILLO_COUNT) return null;
  return numero;
}

export function esPasillo(id: string) {
  return parsePasillo(id) != null;
}

export function etiquetaPasillo(id: string) {
  const numero = parsePasillo(id);
  if (numero == null) return id;
  if (numero === 0) return "Pasillo";
  return `Pasillo ${numero}`;
}

export function locationId(rack: number, level: Level, depth: number) {
  return `${String(rack).padStart(2, "0")}${level}${String(depth).padStart(2, "0")}`;
}

export function parseLocation(id: string) {
  const match = /^(\d{2})([ABCD])(\d{2})$/.exec(id);
  if (!match) return null;
  const rack = Number(match[1]);
  const level = match[2] as Level;
  const depth = Number(match[3]);
  if (rack < 1 || rack > RACK_COUNT) return null;
  if (!LEVELS.includes(level)) return null;
  if (depth < 1 || depth > DEPTH_COUNT) return null;
  return { rack, level, depth };
}

export function allLocationIds() {
  const ids: string[] = [];
  for (let rack = 1; rack <= RACK_COUNT; rack += 1) {
    for (const level of LEVELS) {
      for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) ids.push(locationId(rack, level, depth));
    }
  }
  return ids;
}

export function firstFreeOn(occupied: Set<string>, blocked: Set<string>, levels: readonly Level[]) {
  for (let rack = 1; rack <= RACK_COUNT; rack += 1) {
    for (const level of levels) {
      for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) {
        const id = locationId(rack, level, depth);
        if (!occupied.has(id) && !blocked.has(id)) return id;
      }
    }
  }
  return null;
}

export function firstFree(occupied: Set<string>, blocked: Set<string>) {
  return firstFreeOn(occupied, blocked, LEVELS);
}

export function cabeEnParcial(id: string) {
  if (esPasillo(id)) return true;
  const level = parseLocation(id)?.level;
  return level === "A" || level === "B";
}

export function avisoUbicacionParcial(id: string) {
  return `La paleta del arreglo parcial no puede ir en ${id}. Elige el nivel A, el nivel B o el pasillo.`;
}

export function ubicacionParcialInvalida(locations: string[], desde: number) {
  if (!(desde >= 0)) return null;
  for (let index = desde; index < locations.length; index += 1) {
    const id = locations[index];
    if (id && !cabeEnParcial(id)) return id;
  }
  return null;
}

export function fillReception(count: number, unavailable: Iterable<string>, parcialDesde = count) {
  const taken = new Set(unavailable);
  const ids: string[] = [];
  if (!(count > 0)) return ids;
  const take = (levels: readonly Level[], limit: number) => {
    for (let rack = 1; rack <= RACK_COUNT && ids.length < limit; rack += 1) {
      for (const level of levels) {
        for (let depth = 1; depth <= DEPTH_COUNT && ids.length < limit; depth += 1) {
          const id = locationId(rack, level, depth);
          if (taken.has(id)) continue;
          taken.add(id);
          ids.push(id);
        }
      }
    }
  };
  const corte = Math.min(count, Math.max(0, parcialDesde));
  take(LEVELS, corte);
  take(["A", "B"], count);
  return ids;
}

export function fillRack(rack: number, count: number, unavailable: Iterable<string>, parcialDesde = count) {
  const taken = new Set(unavailable);
  const ids: string[] = [];
  if (!(count > 0) || rack < 1 || rack > RACK_COUNT) return ids;
  const take = (levels: readonly Level[], limit: number) => {
    for (const level of levels) {
      for (let depth = 1; depth <= DEPTH_COUNT && ids.length < limit; depth += 1) {
        const id = locationId(rack, level, depth);
        if (taken.has(id)) continue;
        taken.add(id);
        ids.push(id);
      }
    }
  };
  const corte = Math.min(count, Math.max(0, parcialDesde));
  take(LEVELS, corte);
  take(["A", "B"], count);
  return ids;
}

export function fillFromOrigin(count: number, unavailable: Iterable<string>) {
  const taken = new Set(unavailable);
  const ids: string[] = [];
  if (!(count > 0)) return ids;
  for (let rack = 1; rack <= RACK_COUNT && ids.length < count; rack += 1) {
    for (const level of LEVELS) {
      for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) {
        const id = locationId(rack, level, depth);
        if (taken.has(id)) continue;
        ids.push(id);
        if (ids.length === count) return ids;
      }
    }
  }
  return ids;
}

export function capacityFromSets(occupied: Set<string>, blocked: Set<string>, max = MAX_CAPACITY): Capacity {
  let occupiedCount = 0;
  for (const id of occupied) if (parseLocation(id)) occupiedCount += 1;
  let blockedCount = 0;
  for (const id of blocked) if (parseLocation(id) && !occupied.has(id)) blockedCount += 1;
  const free = max - occupiedCount - blockedCount;
  return {
    max,
    occupied: occupiedCount,
    free,
    blocked: blockedCount,
    occupiedPct: percent(occupiedCount, max),
    freePct: percent(free, max),
    blockedPct: percent(blockedCount, max),
  };
}

export function capacityForRack(rack: number, occupied: Set<string>, blocked: Set<string>) {
  const rackOccupied = new Set<string>();
  const rackBlocked = new Set<string>();
  for (const id of occupied) if (parseLocation(id)?.rack === rack) rackOccupied.add(id);
  for (const id of blocked) if (parseLocation(id)?.rack === rack) rackBlocked.add(id);
  return capacityFromSets(rackOccupied, rackBlocked, RACK_SLOTS);
}

export function resolveAssignment(input: { requestedId: string | null; suggestedId: string | null }) {
  if (input.requestedId === PASILLO) {
    if (input.suggestedId) {
      throw new Error("Todavía hay ubicaciones libres. El pasillo se usa cuando los racks llegan al máximo.");
    }
    return { locationId: PASILLO, temporary: true };
  }
  if (input.requestedId) return { locationId: input.requestedId, temporary: false };
  if (!input.suggestedId) return { locationId: PASILLO, temporary: true };
  return { locationId: input.suggestedId, temporary: false };
}

export function lotStatus(units: number, expiresAt: string, today: string): LotStatus {
  if (units <= 0) return "agotado";
  if (sinVencimiento(expiresAt)) return "vigente";
  if (expiresAt < today) return "vencido";
  if (expiresAt <= addDays(today, ALERT_DAYS)) return "por-vencer";
  return "vigente";
}

export function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}

export type RankedFefo = FefoInput & {
  weight: number;
  expired: boolean;
  priority: number | null;
};

export function rankFefo(rows: FefoInput[], today: string): RankedFefo[] {
  const sorted = [...rows].sort((a, b) => {
    const byExpiry = a.expiresAt.localeCompare(b.expiresAt);
    if (byExpiry !== 0) return byExpiry;
    const byReceipt = a.receivedAt.localeCompare(b.receivedAt);
    if (byReceipt !== 0) return byReceipt;
    return a.locationId.localeCompare(b.locationId);
  });
  let priority = 0;
  return sorted.map((row) => {
    const expired = !sinVencimiento(row.expiresAt) && row.expiresAt < today;
    if (!expired) priority += 1;
    return {
      ...row,
      weight: round3(row.units * row.weightPerUnit),
      expired,
      priority: expired ? null : priority,
    };
  });
}

function percent(part: number, max: number) {
  if (max <= 0) return 0;
  return (part / max) * 100;
}
