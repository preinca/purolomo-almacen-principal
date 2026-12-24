import { daysUntil, sinVencimiento, todayISO } from "./dates";
import type { Measure, MovementType } from "./types";
import { esPasillo, etiquetaPasillo } from "./warehouse";

export function cifrasPaleta(pallet: number) {
  return String(Math.trunc(pallet)).padStart(6, "0");
}

export function formatInt(value: number) {
  return new Intl.NumberFormat("es-VE", { maximumFractionDigits: 0 }).format(value);
}

export function formatPiezas(value: number) {
  return new Intl.NumberFormat("es-VE", { maximumFractionDigits: 3 }).format(value);
}

export function nombrePieza(cantidad: number, unit: string) {
  const base = unit.trim() || "saco";
  if (Math.abs(cantidad - 1) < 0.0005) return base;
  if (base === "saco") return "sacos";
  if (base === "rollo") return "rollos";
  if (base === "unidad") return "unidades";
  return base;
}

export function formatQty(value: number, measure: Measure = "kg") {
  const number = new Intl.NumberFormat("es-VE", { maximumFractionDigits: 3 }).format(value);
  if (measure === "m") return `${number} mts`;
  if (measure === "u") return `${number} und`;
  return `${number} kg`;
}

export function etiquetaMedida(measure: Measure = "kg") {
  if (measure === "m") return "Metros";
  if (measure === "u") return "Unidades";
  return "Kilogramos";
}

export function etiquetaSalida(measure: Measure = "kg", descarte = false) {
  if (measure === "m") return descarte ? "Metros a descartar" : "Metros que salen";
  if (measure === "u") return descarte ? "Unidades a descartar" : "Unidades que salen";
  return descarte ? "Kilos a descartar" : "Kilos que salen";
}

export function formatKg(value: number) {
  return formatQty(value, "kg");
}

const EN_METROS = new Set(["MECM00189", "MECM00351", "MECM00353"]);

export function medidaDe(source: { code?: string; measure?: Measure | null } | null | undefined): Measure {
  if (source?.code && EN_METROS.has(source.code)) return "m";
  if (source?.measure === "u") return "u";
  if (source?.measure === "m") return "m";
  return "kg";
}

export function formatPct(value: number) {
  if (value > 0 && value < 0.1) return "<0,1%";
  return `${value.toFixed(1).replace(".", ",")}%`;
}

export function formatDate(iso: string) {
  if (sinVencimiento(iso)) return "N/A";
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
  if (esPasillo(id)) return etiquetaPasillo(id);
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

export function describeLocations(locations: { locationId: string; shared?: boolean }[]) {
  const placed = locations.filter((location) => !location.shared);
  const shared = locations.filter((location) => location.shared);
  const sharedLine = shared.length === 0 ? null : shared.length === 1 ? `Sobrante en ${shared[0].locationId}` : `Sobrantes en ${shared.map((item) => item.locationId).join(", ")}`;
  if (placed.length === 0) return { title: shared.length > 0 ? "Sobrante" : "Sin saldo", lines: sharedLine ? [sharedLine] : [] };
  if (placed.length === 1) {
    const titulo = esPasillo(placed[0].locationId) ? etiquetaPasillo(placed[0].locationId) : placed[0].locationId;
    return { title: titulo, lines: [formatLocation(placed[0].locationId), ...(sharedLine ? [sharedLine] : [])] };
  }
  const groups = new Map<string, { rack: string; level: string; depths: number[] }>();
  const aisles = new Map<string, number>();
  const loose: string[] = [];
  for (const location of placed) {
    if (esPasillo(location.locationId)) {
      const label = etiquetaPasillo(location.locationId);
      aisles.set(label, (aisles.get(label) ?? 0) + 1);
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
  for (const [label, count] of [...aisles.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"))) {
    lines.push(count === 1 ? `1 en el ${label}` : `${formatInt(count)} en el ${label}`);
  }
  lines.push(...loose);
  if (sharedLine) lines.push(sharedLine);
  return { title: `${formatInt(placed.length)} paletas`, lines };
}

export function placementNotice(ids: string[], aisle = 0) {
  const slots = ids.filter((id) => !esPasillo(id));
  const overflow = aisle + ids.filter((id) => esPasillo(id)).length;
  if (slots.length === 0 && overflow === 0) return "No hay casilleros libres desde el rack 01, piso A, profundidad 01.";
  const described = describeLocations([
    ...slots.map((locationId) => ({ locationId })),
    ...Array.from({ length: overflow }, () => ({ locationId: "PASILLO" })),
  ]);
  const racks = [...new Set(slots.map((id) => id.slice(0, 2)))].sort();
  const count = slots.length + overflow;
  const head = count === 1 ? "Se colocó 1 paleta" : `Se colocaron ${formatInt(count)} paletas`;
  const bridge = racks.length > 1 ? ` El rack ${racks[0]} se llenó y se continuó hasta el rack ${racks[racks.length - 1]}.` : " Desde el rack 01, piso A, profundidad 01.";
  const where = described.lines.join(". ");
  return where ? `${head}.${bridge} ${where}.` : `${head}.${bridge}`;
}

export function expiryPhrase(iso: string, today = todayISO()) {
  if (sinVencimiento(iso)) return "no aplica";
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
    case "eliminacion":
      return "Lote eliminado";
  }
}

export function rackCode(rack: number) {
  return String(rack).padStart(2, "0");
}
