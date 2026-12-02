"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { rackCode } from "@/lib/format";
import type { RackSummary } from "@/lib/types";

const pairs = [
  [2, 3],
  [4, 5],
  [6, 7],
  [8, 9],
  [10, 11],
  [12, 13],
  [14, 15],
];

export function RackOverview({ racks, active }: { racks: RackSummary[]; active?: number }) {
  const byRack = new Map(racks.map((rack) => [rack.rack, rack]));
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const go = () => {
      el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2);
    };
    go();
    const id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className="min-w-0 max-w-full">
      <p className="mb-3 text-center text-sm font-semibold">Todos los Racks</p>
      <div ref={scroller} className="overflow-x-auto overscroll-x-contain">
        <div className="mx-auto flex w-max min-w-full flex-row-reverse items-end justify-center gap-2 sm:gap-3.5">
          <RackTile rack={byRack.get(1)!} active={active === 1} />
          <div className="w-2 shrink-0 sm:w-3" aria-hidden />
          {pairs.map(([low, high]) => (
            <div key={low} className="flex flex-row-reverse gap-0.5">
              <RackTile rack={byRack.get(low)!} active={active === low} />
              <RackTile rack={byRack.get(high)!} active={active === high} />
            </div>
          ))}
          <div className="w-2 shrink-0 sm:w-3" aria-hidden />
          <RackTile rack={byRack.get(16)!} active={active === 16} />
        </div>
      </div>
    </div>
  );
}

function RackTile({ rack, active }: { rack: RackSummary; active: boolean }) {
  const title = `Rack ${rackCode(rack.rack)}: ${rack.occupied} ocupadas, ${rack.free} libres, ${rack.blocked} bloqueadas`;
  return (
    <Link
      href={`/mapa?rack=${rack.rack}`}
      prefetch={false}
      title={title}
      aria-label={title}
      aria-current={active ? "page" : undefined}
      className={`flex w-9 flex-col items-center gap-1 rounded-md px-0.5 py-1 sm:w-12 ${active ? "bg-[#fde8ea]" : "hover:bg-white"}`}
    >
      <span className="flex h-24 w-6 flex-col-reverse overflow-hidden rounded-[3px] border border-[#d5dee6] bg-white sm:h-32 sm:w-8">
        {rack.occupied > 0 && <span className="bg-[#f5c518]" style={{ flex: rack.occupied }} />}
        {rack.blocked > 0 && <span className="bg-[#e30613]" style={{ flex: rack.blocked }} />}
        {rack.free > 0 && <span className="bg-[#e7eef4]" style={{ flex: rack.free }} />}
      </span>
      <span className={`h-[3px] w-full rounded-sm ${active ? "bg-[#e30613]" : "bg-[#c5ced6]"}`} aria-hidden />
      <span className={`font-mono text-xs leading-none ${active ? "font-semibold text-[#e30613]" : "text-ink"}`}>{rackCode(rack.rack)}</span>
    </Link>
  );
}
