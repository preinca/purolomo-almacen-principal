import { daysUntil, todayISO } from "./dates";
import type { MovementType } from "./types";

export function formatInt(value: number) {
  return new Intl.NumberFormat("es-VE", { maximumFractionDigits: 0 }).format(value);
}

export function formatKg(value: number) {
  return `${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 3 }).format(value)} kg`;
}

export function formatPct(value: number) {
  if (value > 0 && value < 0.1) return "<0,1%";
  return `${value.toFixed(1).replace(".", ",")}%`;
}

export function formatDate(iso: string) {
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-VE", { dateStyle: "short", timeStyle: "short" }).format(date);
}

export function formatLocation(id: string) {
  if (id === "PASILLO") return "Pasillo (temporal)";
  const match = /^(\d{2})([ABCD])(\d{2})$/.exec(id);
  if (!match) return id;
  return `Rack ${match[1]} · Nivel ${match[2]} · Profundidad ${match[3]}`;
}

const LEVEL_LABEL: Record<string, string> = {
  A: "piso A",
  B: "nivel B",
  C: "nivel C",
  D: "nivel D",
};

function depthRanges(depths: number[]) {
  const unique = [...new Set(depths)].sort((a, b) => a - b);
  if (unique.length === 0) return "";
  const parts: string[] = [];
  let start = unique[0];
  let previous = unique[0];
  for (let index = 1; index <= unique.length; index += 1) {
    const depth = unique[index];
    if (depth === previous + 1) {
      previous = depth;
      continue;
    }
    const from = String(start).padStart(2, "0");
    const to = String(previous).padStart(2, "0");
    parts.push(start === previous ? from : `${from} a ${to}`);
    start = depth;
    previous = depth;
  }
  return parts.join(", ");
}

export function describeLocations(locations: { locationId: string }[]) {
  if (locations.length === 0) return { title: "Sin saldo", lines: [] as string[] };
  if (locations.length === 1) return { title: locations[0].locationId, lines: [formatLocation(locations[0].locationId)] };
  const groups = new Map<string, { rack: string; level: string; depths: number[] }>();
  let aisle = 0;
  const loose: string[] = [];
  for (const location of locations) {
    if (location.locationId === "PASILLO") {
      aisle += 1;
      continue;
    }
    const match = /^(\d{2})([ABCD])(\d{2})$/.exec(location.locationId);
    if (!match) {
      loose.push(location.locationId);
      continue;
    }
    const key = `${match[1]}-${match[2]}`;
    const group = groups.get(key) ?? { rack: match[1], level: match[2], depths: [] };
    group.depths.push(Number(match[3]));
    groups.set(key, group);
  }
  const lines = [...groups.values()]
    .sort((a, b) => a.rack.localeCompare(b.rack) || a.level.localeCompare(b.level))
    .map((group) => `Rack ${group.rack} · ${LEVEL_LABEL[group.level] ?? group.level} · ${depthRanges(group.depths)}`);
  if (aisle === 1) lines.push("1 en el pasillo");
  if (aisle > 1) lines.push(`${aisle} en el pasillo`);
  lines.push(...loose);
  return { title: `${formatInt(locations.length)} paletas`, lines };
}

export function expiryPhrase(iso: string, today = todayISO()) {
  const days = daysUntil(iso, today);
  if (days === 0) return "vence hoy";
  if (days === 1) return "vence en 1 día";
  if (days > 1) return `vence en ${days} días`;
  if (days === -1) return "venció hace 1 día";
  return `venció hace ${Math.abs(days)} días`;
}

export function movementLabel(type: MovementType) {
  switch (type) {
    case "entrada":
      return "Entrada";
    case "salida":
      return "Salida";
    case "reubicacion":
      return "Reubicación";
    case "bloqueo":
      return "Bloqueo";
    case "desbloqueo":
      return "Desbloqueo";
  }
}

export function rackCode(rack: number) {
  return String(rack).padStart(2, "0");
}
