"use client";

import { useMemo, useState } from "react";
import { RelocateForm } from "@/components/relocate-form";
import { MovePallet } from "@/components/move-pallet";
import { formatInt, formatQty, formatLocation } from "@/lib/format";
import { esPasillo, etiquetaPasillo, parsePasillo } from "@/lib/warehouse";
import type { LotLocation, Measure } from "@/lib/types";

type Place = LotLocation & { weight: number };

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, "");
}

function placeText(stock: Place) {
  const pallet = stock.pallet != null ? `p${stock.pallet} paleta ${stock.pallet}` : "";
  return fold(`${stock.locationId} ${pallet} ${formatLocation(stock.locationId)}`);
}

function groupKey(locationId: string) {
  const pasillo = parsePasillo(locationId);
  if (pasillo != null) return pasillo === 0 ? "pasillo" : `pasillo-${pasillo}`;
  const match = /^(\d{2})([ABCD])(\d{2})$/.exec(locationId);
  if (!match) return "otras";
  return `${match[1]}-${match[2]}`;
}

function groupTitle(key: string) {
  if (key === "pasillo") return "Pasillo";
  if (key.startsWith("pasillo-")) return `Pasillo ${key.slice("pasillo-".length)}`;
  if (key === "otras") return "Otras ubicaciones";
  const [rack, level] = key.split("-");
  const name = level === "A" ? "piso A" : level === "B" ? "nivel B" : level === "C" ? "nivel C" : "nivel D";
  return `Rack ${rack} · ${name}`;
}

export function StockPlaces({
  stocks,
  unit,
  measure = "kg",
  lotId,
  suggestion,
  canRelocate = false,
  canMove = false,
  unavailable = [],
  hosts = [],
}: {
  stocks: Place[];
  unit: string;
  measure?: Measure;
  lotId: string;
  suggestion: string | null;
  canRelocate?: boolean;
  canMove?: boolean;
  unavailable?: string[];
  hosts?: string[];
}) {
  const [query, setQuery] = useState("");
  const needle = fold(query);
  const visible = useMemo(() => (needle ? stocks.filter((stock) => placeText(stock).includes(needle)) : stocks), [needle, stocks]);
  const groups = useMemo(() => {
    const map = new Map<string, Place[]>();
    for (const stock of visible) {
      const key = groupKey(stock.locationId);
      const list = map.get(key) ?? [];
      list.push(stock);
      map.set(key, list);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, items]) => ({
        key,
        title: groupTitle(key),
        items: [...items].sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0) || a.locationId.localeCompare(b.locationId)),
      }));
  }, [visible]);

  return (
    <section className="no-print panel">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-semibold">Ubicación y saldo</h2>
        <p className="text-sm text-stone-600">
          {formatInt(stocks.filter((stock) => !stock.shared).length)} {stocks.filter((stock) => !stock.shared).length === 1 ? "paleta" : "paletas"}
          {stocks.some((stock) => stock.shared) ? ` · ${formatInt(stocks.filter((stock) => stock.shared).length)} sobrante` : ""}
        </p>
      </div>
      {stocks.length > 6 ? (
        <label className="mt-3 block text-sm font-medium">
          Buscar paleta o casillero
          <input className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Por ejemplo, 03A05 o paleta 12" />
        </label>
      ) : null}
      {visible.length === 0 ? (
        <p className="mt-3 text-sm">Ninguna paleta coincide con esa búsqueda.</p>
      ) : (
        <div className="mt-4 grid gap-4">
          {groups.map((group) => (
            <div key={group.key}>
              <h3 className="text-sm font-semibold">{group.title}</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((stock) => (
                  <li key={stock.stockId} className="rounded-lg border border-line px-3 py-2 text-sm">
                    <p className="font-mono font-semibold">
                      {stock.shared ? "Sobrante · " : stock.pallet != null ? `P${String(stock.pallet).padStart(2, "0")} · ` : ""}
                      {esPasillo(stock.locationId) ? etiquetaPasillo(stock.locationId) : stock.locationId}
                    </p>
                    <p className="text-xs text-stone-600">{stock.shared ? "Comparte este casillero. " : ""}{formatLocation(stock.locationId)}</p>
                    <p className="tabular-nums">
                      {formatInt(stock.units)} {unit} · {formatQty(stock.weight, measure)}
                    </p>
                    {canRelocate && stock.temporary ? <RelocateForm stockId={stock.stockId} lotId={lotId} suggestion={suggestion} /> : null}
                    {canMove && !stock.temporary && stock.shared ? (
                      <MovePallet stockId={stock.stockId} lotId={lotId} unavailable={unavailable} share hosts={hosts} current={stock.locationId} label="Cambiar la paleta de apoyo" />
                    ) : canMove && !stock.temporary ? (
                      <MovePallet stockId={stock.stockId} lotId={lotId} unavailable={unavailable} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
