export function enlacePlanilla(
  lotId: string,
  label?: { locationId: string; pallet: number | null; shared?: boolean },
) {
  const base = `/etiquetas/planilla/${encodeURIComponent(lotId)}`;
  if (!label) return base;
  const query = new URLSearchParams({ ubicacion: label.locationId });
  if (label.shared || label.pallet === 0) query.set("paleta", "0");
  else if (label.pallet != null) query.set("paleta", String(label.pallet));
  return `${base}?${query}`;
}
