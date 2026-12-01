import { formatInt, formatPct } from "@/lib/format";
import type { Capacity } from "@/lib/types";

export function CapacityPanel({ capacity, title, note }: { capacity: Capacity; title: string; note?: string }) {
  const label = `Ocupado ${formatPct(capacity.occupiedPct)}, libre ${formatPct(capacity.freePct)}, bloqueado ${formatPct(capacity.blockedPct)}`;
  return (
    <section className="panel border-t-4 border-t-copper">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-stone-600">
          Máxima <span className="font-semibold tabular-nums text-ink">{formatInt(capacity.max)}</span>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <figure className="min-w-0">
          <figcaption className="text-[10px] font-semibold uppercase tracking-wide text-stone-500 sm:text-xs">Actual</figcaption>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#8a6a10] sm:text-3xl">{formatPct(capacity.occupiedPct)}</p>
          <p className="text-xs tabular-nums leading-4 text-stone-700 sm:text-sm">{formatInt(capacity.occupied)} ocupadas</p>
        </figure>
        <figure className="min-w-0">
          <figcaption className="text-[10px] font-semibold uppercase tracking-wide text-stone-500 sm:text-xs">Libre</figcaption>
          <p className="mt-1 text-xl font-semibold tabular-nums text-free sm:text-3xl">{formatPct(capacity.freePct)}</p>
          <p className="text-xs tabular-nums leading-4 text-stone-700 sm:text-sm">{formatInt(capacity.free)} libres</p>
        </figure>
        <figure className="min-w-0">
          <figcaption className="text-[10px] font-semibold uppercase tracking-wide text-stone-500 sm:text-xs">Bloqueada</figcaption>
          <p className="mt-1 text-xl font-semibold tabular-nums text-blocked sm:text-3xl">{formatPct(capacity.blockedPct)}</p>
          <p className="text-xs tabular-nums leading-4 text-stone-700 sm:text-sm">{formatInt(capacity.blocked)} bloqueadas</p>
        </figure>
      </div>
      <div className="mt-4 flex h-4 overflow-hidden rounded-full border border-line bg-white" role="img" aria-label={label}>
        {capacity.occupied > 0 && <div className="bg-[#f5c518]" style={{ flex: capacity.occupied, minWidth: 8 }} />}
        {capacity.free > 0 && <div className="bg-[#e7eef4]" style={{ flex: capacity.free, minWidth: 8 }} />}
        {capacity.blocked > 0 && <div className="bg-[#e30613]" style={{ flex: capacity.blocked, minWidth: 8 }} />}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        <li className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#f5c518]" /> Ocupado</li>
        <li className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#e7eef4]" /> Libre</li>
        <li className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#e30613]" /> Bloqueado</li>
      </ul>
      <p className="mt-3 text-xs leading-5 tabular-nums text-stone-600">
        {formatInt(capacity.occupied)} ocupadas + {formatInt(capacity.free)} libres + {formatInt(capacity.blocked)} bloqueadas = {formatInt(capacity.max)}
      </p>
      {note ? <p className="mt-1 text-xs text-stone-500">{note}</p> : null}
    </section>
  );
}
