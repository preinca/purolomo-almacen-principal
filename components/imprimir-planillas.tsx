"use client";

export function ImprimirPlanillas({
  labels,
}: {
  labels: { lotId: string; locationId: string; pallet: number | null; shared?: boolean }[];
}) {
  const pedidos = labels.map((label) => ({
    lotId: label.lotId,
    locationId: label.locationId,
    pallet: label.shared ? 0 : label.pallet,
    shared: label.shared === true,
  }));
  if (pedidos.length > 150) {
    return <p className="text-sm text-stone-600">Acota la búsqueda: hay demasiadas paletas para imprimirlas juntas.</p>;
  }
  return (
    <form method="post" action="/etiquetas/planilla">
      <input type="hidden" name="paletas" value={JSON.stringify(pedidos)} />
      <button className="btn" type="submit" disabled={pedidos.length === 0}>
        Imprimir planillas
      </button>
    </form>
  );
}
