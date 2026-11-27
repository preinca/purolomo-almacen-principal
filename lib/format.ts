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
