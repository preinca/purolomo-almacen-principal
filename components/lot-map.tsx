"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { rackCode } from "@/lib/format";
import { DEPTH_COUNT, LEVELS, esPasillo, locationId, parseLocation } from "@/lib/warehouse";
import type { Level } from "@/lib/types";

type Kind = "lote" | "otro" | "libre" | "bloqueado";

const pairs = [
  [2, 3],
  [4, 5],
  [6, 7],
  [8, 9],
  [10, 11],
  [12, 13],
  [14, 15],
];

export function LotMap({
  lotId,
  locations,
  occupied,
  blocked,
}: {
  lotId: string;
  locations: string[];
  occupied: string[];
  blocked: string[];
}) {
  const [open, setOpen] = useState(false);
  const [rack, setRack] = useState<number | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const mine = useMemo(() => new Set(locations.filter((id) => parseLocation(id))), [locations]);
  const taken = useMemo(() => new Set(occupied), [occupied]);
  const closed = useMemo(() => new Set(blocked), [blocked]);
  const enPasillo = locations.filter((id) => esPasillo(id)).length;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open || rack != null) return;
    const frame = requestAnimationFrame(() => {
      const el = scroller.current;
      const mark = el?.querySelector<HTMLElement>("[data-lote='1']");
      if (!el || !mark) return;
      el.scrollLeft = Math.max(0, mark.offsetLeft - (el.clientWidth - mark.offsetWidth) / 2);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, rack]);

  function kindOf(id: string): Kind {
    if (mine.has(id)) return "lote";
    if (taken.has(id)) return "otro";
    if (closed.has(id)) return "bloqueado";
    return "libre";
  }

  function counts(number: number) {
    const tally = { lote: 0, otro: 0, libre: 0, bloqueado: 0 };
    for (const level of LEVELS) {
      for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) tally[kindOf(locationId(number, level, depth))] += 1;
    }
    return tally;
  }

  function abrir() {
    setRack(null);
    setActiveId(null);
    setOpen(true);
  }

  function cerrar() {
    setOpen(false);
    setRack(null);
    setActiveId(null);
  }

  return (
    <>
      <button type="button" className="btn-quiet" onClick={abrir}>
        Visualizar
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="w-[min(1280px,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-auto rounded-xl border border-line bg-card p-4 text-ink shadow-[0_16px_40px_rgba(7,20,34,0.18)] backdrop:bg-[#071422]/40 sm:p-5"
        onClose={cerrar}
        onCancel={(event) => {
          if (rack != null) {
            event.preventDefault();
            setRack(null);
            setActiveId(null);
          }
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">
              {rack == null ? "Dónde está este lote" : `Rack ${rackCode(rack)}`}
            </h2>
            <p className="mt-1 font-mono text-sm text-stone-600">{lotId}</p>
          </div>
          <button type="button" className="btn-quiet" onClick={cerrar}>
            Cerrar
          </button>
        </div>
        {enPasillo > 0 ? (
          <p className="mt-3 text-sm text-stone-700">
            {enPasillo === 1 ? "1 paleta está en el pasillo" : `${enPasillo} paletas están en el pasillo`} y no sale en los racks.
          </p>
        ) : null}
        {rack == null ? (
          <div className="mt-4">
            <p className="mb-3 text-center text-sm font-semibold">Todos los racks</p>
            <p className="mb-3 text-center text-sm text-stone-700">El verde es este lote. Elige un rack verde para ver sus casilleros.</p>
            <div ref={scroller} className="overflow-x-auto overscroll-x-contain pb-1">
              <div className="mx-auto flex w-max min-w-full flex-row-reverse items-end justify-center gap-2 sm:gap-3.5">
                <RackTile tally={counts(1)} number={1} onOpen={setRack} />
                <div className="w-2 shrink-0 sm:w-3" aria-hidden />
                {pairs.map(([low, high]) => (
                  <div key={low} className="flex flex-row-reverse gap-0.5">
                    <RackTile tally={counts(low)} number={low} onOpen={setRack} />
                    <RackTile tally={counts(high)} number={high} onOpen={setRack} />
                  </div>
                ))}
                <div className="w-2 shrink-0 sm:w-3" aria-hidden />
                <RackTile tally={counts(16)} number={16} onOpen={setRack} />
              </div>
            </div>
          </div>
        ) : (
          <RackSlots
            rack={rack}
            kindOf={kindOf}
            activeId={activeId}
            onActive={setActiveId}
            onBack={() => {
              setRack(null);
              setActiveId(null);
            }}
          />
        )}
        <ul className="mt-4 flex flex-wrap gap-3 text-xs text-stone-700">
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#1f7a45]" /> Este lote</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#8d97a1]" /> Otra materia prima</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#e7eef4]" /> Libre</li>
          <li className="flex items-center gap-1"><span className="cell-blocked h-3 w-3 rounded-sm" /> Bloqueado</li>
        </ul>
      </dialog>
    </>
  );
}

function RackTile({
  number,
  tally,
  onOpen,
}: {
  number: number;
  tally: Record<Kind, number>;
  onOpen: (rack: number) => void;
}) {
  const tiene = tally.lote > 0;
  const title = tiene
    ? `Rack ${rackCode(number)}: ${tally.lote} ${tally.lote === 1 ? "casillero" : "casilleros"} de este lote. Abrir.`
    : `Rack ${rackCode(number)}: sin paletas de este lote`;
  const body = (
    <>
      <span className="flex h-24 w-6 flex-col-reverse overflow-hidden rounded-[3px] border border-[#d5dee6] bg-white sm:h-32 sm:w-8">
        {tally.lote > 0 ? <span className="min-h-1.5 bg-[#1f7a45]" style={{ flex: tally.lote }} /> : null}
        {tally.otro > 0 ? <span className="bg-[#8d97a1]" style={{ flex: tally.otro }} /> : null}
        {tally.bloqueado > 0 ? <span className="bg-[#e30613]" style={{ flex: tally.bloqueado }} /> : null}
        {tally.libre > 0 ? <span className="bg-[#e7eef4]" style={{ flex: tally.libre }} /> : null}
      </span>
      <span className={`h-[3px] w-full rounded-sm ${tiene ? "bg-[#1f7a45]" : "bg-[#c5ced6]"}`} aria-hidden />
      <span className={`font-mono text-xs leading-none ${tiene ? "font-semibold text-[#1f7a45]" : "text-ink"}`}>{rackCode(number)}</span>
    </>
  );
  if (!tiene) {
    return (
      <div data-lote="0" className="flex w-9 flex-col items-center gap-1 px-0.5 py-1 sm:w-12" title={title} aria-label={title}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" data-lote="1" title={title} aria-label={title} onClick={() => onOpen(number)} className="flex w-9 flex-col items-center gap-1 rounded-md px-0.5 py-1 hover:bg-white sm:w-12">
      {body}
    </button>
  );
}

function RackSlots({
  rack,
  kindOf,
  activeId,
  onActive,
  onBack,
}: {
  rack: number;
  kindOf: (id: string) => Kind;
  activeId: string | null;
  onActive: (id: string) => void;
  onBack: () => void;
}) {
  const rows = [...LEVELS].reverse();
  const activeKind = activeId ? kindOf(activeId) : null;
  return (
    <div className="mt-4">
      <button type="button" className="btn-quiet" onClick={onBack}>
        Volver a los racks
      </button>
      <p className="mt-3 text-sm text-stone-700">Profundidad 01 a 42. El nivel D queda arriba y el A, en el piso. Verde es este lote y gris es otra materia prima.</p>
      <div className="mt-3 min-w-0 max-w-full overflow-x-auto pb-1">
        <div className="grid w-full min-w-[880px] grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] items-center gap-x-2.5 gap-y-1.5">
          <div className="sticky left-0 z-10 h-full border-r border-line bg-card" />
          {chunk(
            Array.from({ length: DEPTH_COUNT }, (_, index) => String(index + 1).padStart(2, "0")),
            6,
          ).map((group) => (
            <div key={group[0]} className="grid grid-cols-6 gap-0.5">
              {group.map((depth, index) => (
                <div key={depth} className={`text-center font-mono text-[10px] leading-4 ${index === 0 ? "font-semibold text-ink" : "text-stone-500"}`}>
                  {depth}
                </div>
              ))}
            </div>
          ))}
          {rows.map((level) => (
            <div key={level} className="contents">
              <div className="sticky left-0 z-10 border-r border-line bg-card pr-2">
                <p className="font-mono text-sm font-semibold leading-none">{level}</p>
                <p className="mt-0.5 text-[10px] leading-none text-stone-500">{level === "D" ? "arriba" : level === "A" ? "piso" : "\u00a0"}</p>
              </div>
              {chunk(
                Array.from({ length: DEPTH_COUNT }, (_, index) => locationId(rack, level, index + 1)),
                6,
              ).map((group) => (
                <div key={group[0]} className="grid grid-cols-6 gap-0.5">
                  {group.map((id) => {
                    const kind = kindOf(id);
                    const current = activeId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        title={celdaTexto(id, kind)}
                        aria-label={celdaTexto(id, kind)}
                        aria-current={current ? "true" : undefined}
                        onClick={() => onActive(id)}
                        className={`aspect-square w-full rounded-[3px] ${celdaClase(kind)} ${current ? "shadow-[inset_0_0_0_2px_#071422]" : ""}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-sm" aria-live="polite">
        {activeId && activeKind ? `${activeId} · ${etiqueta(activeKind)}` : "Elige un casillero para ver su código."}
      </p>
    </div>
  );
}

function etiqueta(kind: Kind) {
  if (kind === "lote") return "este lote";
  if (kind === "otro") return "otra materia prima";
  if (kind === "bloqueado") return "bloqueado";
  return "libre";
}

function celdaTexto(id: string, kind: Kind) {
  return `${id}, ${etiqueta(kind)}`;
}

function celdaClase(kind: Kind) {
  if (kind === "lote") return "bg-[#1f7a45]";
  if (kind === "otro") return "bg-[#8d97a1]";
  if (kind === "bloqueado") return "cell-blocked";
  return "bg-[#e7eef4]";
}

function chunk<T>(items: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}
