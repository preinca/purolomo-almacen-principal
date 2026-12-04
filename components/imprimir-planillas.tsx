"use client";

import { BotonPlanilla } from "@/components/boton-planilla";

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
    <BotonPlanilla pedidos={pedidos} className="btn">
      Imprimir planillas
    </BotonPlanilla>
  );
}
