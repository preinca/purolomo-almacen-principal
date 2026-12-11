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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-semibold">Ubicación y saldo</h2>
          <p className="mt-1 text-sm text-stone-600">
            {formatInt(paletas)} {paletas === 1 ? "paleta" : "paletas"}
            {sobrantes > 0 ? ` · ${formatInt(sobrantes)} ${sobrantes === 1 ? "sobrante" : "sobrantes"}` : ""}
          </p>
        </div>
        <LotMap lotId={lotId} locations={stocks.map((stock) => stock.locationId)} occupied={ocupacion.occupied} blocked={ocupacion.blocked} />
      </div>
    </section>
  );
}
