"use client";

import { LotMap } from "@/components/lot-map";
import { formatInt } from "@/lib/format";
import type { LotLocation } from "@/lib/types";

export function StockPlaces({
  stocks,
  lotId,
  ocupacion,
}: {
  stocks: LotLocation[];
  lotId: string;
  ocupacion: { occupied: string[]; blocked: string[] };
}) {
  const paletas = stocks.filter((stock) => !stock.shared).length;
  const sobrantes = stocks.filter((stock) => stock.shared).length;
  return (
    <section className="no-print panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Ubicación y saldo</h2>
          <LotMap lotId={lotId} locations={stocks.map((stock) => stock.locationId)} occupied={ocupacion.occupied} blocked={ocupacion.blocked} />
        </div>
        <p className="text-sm text-stone-600">
          {formatInt(paletas)} {paletas === 1 ? "paleta" : "paletas"}
          {sobrantes > 0 ? ` · ${formatInt(sobrantes)} sobrante` : ""}
        </p>
      </div>
    </section>
  );
}
