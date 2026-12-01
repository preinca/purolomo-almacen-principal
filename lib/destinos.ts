import type { ExitDestination } from "./types";

export const DESTINOS: { id: ExitDestination; label: string }[] = [
  { id: "produccion", label: "Producción" },
  { id: "prestamo", label: "Préstamo" },
  { id: "venta", label: "Venta" },
  { id: "descarte", label: "Descarte" },
];

export function esDestino(value: string): value is ExitDestination {
  return DESTINOS.some((item) => item.id === value);
}

export function destinoLabel(value: string | null | undefined) {
  return DESTINOS.find((item) => item.id === value)?.label ?? "";
}
