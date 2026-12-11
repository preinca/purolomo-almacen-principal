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
  const [grupo, setGrupo] = useState(0);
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
    setGrupo(0);
    setActiveId(null);
    setOpen(true);
  }

  function cerrar() {
    setOpen(false);
    setRack(null);
    setGrupo(0);
    setActiveId(null);
  }

  function abrirRack(number: number) {
    setGrupo(grupoDelLote(number, mine));
    setActiveId(null);
    setRack(number);
  }

  return (
    <>
      <button type="button" className="btn-quiet w-full sm:w-auto" onClick={abrir}>
        Visualizar
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="mapa-lote w-[min(1280px,calc(100vw-2rem))] max-h-[100dvh] overflow-auto rounded-xl border border-line bg-card p-0 text-ink shadow-[0_16px_40px_rgba(7,20,34,0.18)] backdrop:bg-[#071422]/40"
        onClose={cerrar}
        onCancel={(event) => {
          if (rack != null) {
            event.preventDefault();
            setRack(null);
            setGrupo(0);
            setActiveId(null);
          }
        }}
      >
        <div className="sticky top-0 z-20 flex items-start justify-between gap-3 border-b border-line bg-card px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold">
              {rack == null ? "Dónde está este lote" : `Rack ${rackCode(rack)}`}
            </h2>
            <p className="mt-1 break-all font-mono text-sm text-stone-600">{lotId}</p>
          </div>
          <button type="button" className="btn-quiet shrink-0" onClick={cerrar}>
            Cerrar
          </button>
        </div>
        <div className="mapa-lote-cuerpo px-4 pt-4 sm:px-5">
        {enPasillo > 0 ? (
          <p className="text-sm text-stone-700">
            {enPasillo === 1 ? "1 paleta está en el pasillo" : `${enPasillo} paletas están en el pasillo`} y no sale en los racks.
          </p>
        ) : null}
        {rack == null ? (
          <div className={enPasillo > 0 ? "mt-4" : ""}>
            <p className="mb-3 text-center text-sm font-semibold">Todos los racks</p>
            <p className="mb-3 text-center text-sm text-stone-700">El verde es este lote. Elige un rack verde para ver sus casilleros. <span className="sm:hidden">Desliza para ver el resto.</span></p>
            <div ref={scroller} className="overflow-x-auto overscroll-x-contain pb-1 touch-pan-x">
              <div className="mx-auto flex w-max min-w-full flex-row-reverse items-end justify-center gap-2 sm:gap-3.5">
                <RackTile tally={counts(1)} number={1} onOpen={abrirRack} />
                <div className="w-2 shrink-0 sm:w-3" aria-hidden />
                {pairs.map(([low, high]) => (
                  <div key={low} className="flex flex-row-reverse gap-0.5">
                    <RackTile tally={counts(low)} number={low} onOpen={abrirRack} />
                    <RackTile tally={counts(high)} number={high} onOpen={abrirRack} />
                  </div>
                ))}
                <div className="w-2 shrink-0 sm:w-3" aria-hidden />
                <RackTile tally={counts(16)} number={16} onOpen={abrirRack} />
              </div>
            </div>
          </div>
        ) : (
          <RackSlots
            rack={rack}
            grupo={grupo}
            onGrupo={setGrupo}
            kindOf={kindOf}
            activeId={activeId}
            onActive={setActiveId}
            onBack={() => {
              setRack(null);
              setGrupo(0);
              setActiveId(null);
            }}
          />
        )}
        <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-2 text-xs text-stone-700">
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#1f7a45]" /> Este lote</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#8d97a1]" /> Otra materia prima</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#e7eef4]" /> Libre</li>
          <li className="flex items-center gap-1"><span className="cell-blocked h-3 w-3 rounded-sm" /> Bloqueado</li>
        </ul>
        </div>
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
      <div data-lote="0" className="flex w-11 flex-col items-center gap-1 px-0.5 py-1 sm:w-12" title={title} aria-label={title}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" data-lote="1" title={title} aria-label={title} onClick={() => onOpen(number)} className="flex min-h-11 w-11 touch-manipulation flex-col items-center gap-1 rounded-md px-0.5 py-1 hover:bg-white sm:w-12">
      {body}
    </button>
  );
}

function RackSlots({
  rack,
  grupo,
  onGrupo,
  kindOf,
  activeId,
  onActive,
  onBack,
}: {
  rack: number;
  grupo: number;
  onGrupo: (grupo: number) => void;
  kindOf: (id: string) => Kind;
  activeId: string | null;
  onActive: (id: string) => void;
  onBack: () => void;
}) {
  const rows = [...LEVELS].reverse();
  const tramos = useRef<HTMLDivElement>(null);
  const profundidades = Array.from({ length: DEPTH_COUNT }, (_, index) => index + 1);
  const tramosDe = chunk(profundidades, 6);
  const activo = tramosDe[grupo] ?? tramosDe[0];
  const activeKind = activeId ? kindOf(activeId) : null;

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const caja = tramos.current;
      const marca = caja?.querySelector<HTMLElement>("[aria-selected='true']");
      if (!caja || !marca) return;
      caja.scrollLeft = Math.max(0, marca.offsetLeft - (caja.clientWidth - marca.offsetWidth) / 2);
    });
    return () => cancelAnimationFrame(frame);
  }, [grupo, rack]);

  return (
    <div>
      <button type="button" className="btn-quiet w-full sm:w-auto" onClick={onBack}>
        Volver a los racks
      </button>
      <p className="mt-3 text-sm text-stone-700 md:hidden">
        Profundidad {String(activo[0]).padStart(2, "0")} a {String(activo[activo.length - 1]).padStart(2, "0")}. El nivel D queda arriba y el A, en el piso.
      </p>
      <div ref={tramos} className="mt-3 flex gap-2 overflow-x-auto overscroll-x-contain pb-1 touch-pan-x md:hidden" role="tablist" aria-label="Tramo de profundidad">
        {tramosDe.map((tramo, index) => {
          const tiene = tramo.some((depth) => rows.some((level) => kindOf(locationId(rack, level, depth)) === "lote"));
          const pressed = index === grupo;
          return (
            <button
              key={tramo[0]}
              type="button"
              role="tab"
              onClick={() => onGrupo(index)}
              aria-selected={pressed}
              className={`min-h-11 shrink-0 touch-manipulation rounded-lg border px-3 font-mono text-sm ${pressed ? "border-[#1f7a45] bg-[#1f7a45] text-white" : tiene ? "border-[#1f7a45] bg-white font-semibold text-[#1f7a45]" : "border-line bg-white text-ink"}`}
            >
              {String(tramo[0]).padStart(2, "0")}–{String(tramo[tramo.length - 1]).padStart(2, "0")}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2 md:hidden">
        <div />
        <div className="grid grid-cols-6 gap-1.5">
          {activo.map((depth, index) => (
            <div key={depth} className={`text-center font-mono text-xs leading-4 ${index === 0 ? "font-semibold text-ink" : "text-stone-500"}`}>
              {String(depth).padStart(2, "0")}
            </div>
          ))}
        </div>
        {rows.map((level) => (
          <div key={level} className="contents">
            <div>
              <p className="font-mono text-sm font-semibold leading-none">{level}</p>
              <p className="mt-0.5 text-[10px] leading-none text-stone-500">{level === "D" ? "arriba" : level === "A" ? "piso" : "\u00a0"}</p>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {activo.map((depth) => {
                const id = locationId(rack, level, depth);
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
                    className={`aspect-square w-full min-h-11 touch-manipulation rounded-[3px] ${celdaClase(kind)} ${current ? "shadow-[inset_0_0_0_2px_#071422]" : ""}`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 hidden text-sm text-stone-700 md:block">Profundidad 01 a 42. El nivel D queda arriba y el A, en el piso. Verde es este lote y gris es otra materia prima.</p>
      <div className="mt-3 hidden min-w-0 max-w-full overflow-x-auto pb-1 md:block">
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

function grupoDelLote(rack: number, mine: Set<string>) {
  let depth = 0;
  for (const id of mine) {
    const parsed = parseLocation(id);
    if (!parsed || parsed.rack !== rack) continue;
    if (depth === 0 || parsed.depth < depth) depth = parsed.depth;
  }
  if (depth === 0) return 0;
  return Math.floor((depth - 1) / 6);
}

function chunk<T>(items: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}
