"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { blockSlots, unblockSlots } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { MovePallet } from "@/components/move-pallet";
import { formatLocation } from "@/lib/format";
import type { Level, MapCell } from "@/lib/types";

type LevelRow = { level: Level; name: string; cells: MapCell[] };

export function MapBoard({
  levels,
  canBlock = false,
  canMove = false,
  unavailable = [],
}: {
  levels: LevelRow[];
  canBlock?: boolean;
  canMove?: boolean;
  unavailable?: string[];
}) {
  const router = useRouter();
  const cells = useMemo(() => levels.flatMap((level) => level.cells), [levels]);
  const [mode, setMode] = useState<"ver" | "bloquear">("ver");
  const [selected, setSelected] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(cells[0]?.id ?? null);
  const [reason, setReason] = useState("Seguridad: ");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const rows = useMemo(() => [...levels].reverse(), [levels]);
  const active = cells.find((cell) => cell.id === activeId) ?? null;
  const selectedCells = cells.filter((cell) => selected.includes(cell.id));
  const toBlock = selectedCells.filter((cell) => cell.state === "libre").map((cell) => cell.id);
  const toUnblock = selectedCells.filter((cell) => cell.state === "bloqueado").map((cell) => cell.id);

  function onCell(cell: MapCell) {
    setActiveId(cell.id);
    if (mode === "ver") return;
    if (cell.state === "ocupado") {
      setMessage("Retira el lote antes de bloquear esta ubicación.");
      return;
    }
    setMessage(null);
    setSelected((current) => (current.includes(cell.id) ? current.filter((id) => id !== cell.id) : [...current, cell.id]));
  }

  function run(task: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) {
    startTransition(async () => {
      const result = await task();
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setSelected([]);
      setMessage(result.message);
      router.refresh();
    });
  }

  return (
    <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="panel min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {canBlock ? (
            <div role="group" aria-label="Modo del mapa" className="flex rounded-md border border-line p-1">
              <button type="button" className={`rounded px-3 py-1.5 text-sm ${mode === "ver" ? "bg-copper text-white" : ""}`} aria-pressed={mode === "ver"} onClick={() => setMode("ver")}>
                Consultar
              </button>
              <button type="button" className={`rounded px-3 py-1.5 text-sm ${mode === "bloquear" ? "bg-copper text-white" : ""}`} aria-pressed={mode === "bloquear"} onClick={() => setMode("bloquear")}>
                Bloquear
              </button>
            </div>
          ) : null}
          <p className="text-sm text-[#5c5c5c]">Profundidad 01 a 42, en grupos de seis y con el mismo sentido en todos los racks. El nivel D queda arriba y el A, en el piso.</p>
        </div>
        <div className="min-w-0 max-w-full overflow-x-auto pb-1">
          <div className="grid w-full min-w-[880px] grid-cols-[3.25rem_repeat(7,minmax(0,1fr))] items-center gap-x-2.5 gap-y-1.5">
            <div className="sticky left-0 z-10 h-full border-r border-line bg-card" />
            {depthNumbers().map((group) => (
              <div key={group[0]} className="grid grid-cols-6 gap-0.5">
                {group.map((depth, index) => (
                  <div key={depth} className={`text-center font-mono text-[10px] leading-4 ${index === 0 ? "font-semibold text-ink" : "text-stone-500"}`}>
                    {depth}
                  </div>
                ))}
              </div>
            ))}
            {rows.map((level) => (
              <div key={level.level} className="contents">
                <div className="sticky left-0 z-10 border-r border-line bg-card pr-2">
                  <p className="font-mono text-sm font-semibold leading-none">{level.level}</p>
                  <p className="mt-0.5 text-[10px] leading-none text-stone-500">{levelHint(level.level)}</p>
                </div>
                {chunk(level.cells, 6).map((group) => (
                  <div key={group[0].id} className="grid grid-cols-6 gap-0.5">
                    {group.map((cell) => {
                      const pressed = selected.includes(cell.id);
                      const current = activeId === cell.id;
                      return (
                        <button
                          key={cell.id}
                          type="button"
                          title={cellTitle(cell)}
                          aria-label={cellTitle(cell)}
                          aria-current={current ? "true" : undefined}
                          aria-pressed={mode === "bloquear" ? pressed : undefined}
                          onClick={() => onCell(cell)}
                          className={`aspect-square w-full rounded-[3px] ${cellClass(cell)} ${markClass(pressed, current)}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <ul className="mt-4 flex flex-wrap gap-3 text-xs text-stone-600">
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#e7eef4]" /> Libre</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#f5c518]" /> Vigente</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#ef8d2a]" /> Por vencer</li>
          <li className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-[#9f0a14]" /> Vencido</li>
          <li className="flex items-center gap-1"><span className="cell-blocked h-3 w-3 rounded-sm" /> Bloqueado</li>
        </ul>
      </div>
      <aside className="panel h-fit">
        <h2 className="font-semibold">Ubicación</h2>
        {active ? <CellDetail cell={active} canMove={canMove} unavailable={unavailable} /> : <p className="mt-2 text-sm">Elige una celda del mapa.</p>}
        {mode === "bloquear" ? (
          <div className="mt-4 grid gap-3 border-t border-line pt-4">
            <p className="text-sm" aria-live="polite">
              {toBlock.length} para bloquear · {toUnblock.length} para habilitar
            </p>
            <label className="text-sm font-medium">
              Motivo
              <input className="field" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={140} />
            </label>
            <button type="button" className="btn-danger" disabled={pending || toBlock.length === 0} onClick={() => run(() => blockSlots(toBlock, reason))}>
              Bloquear selección
            </button>
            <button type="button" className="btn-quiet" disabled={pending || toUnblock.length === 0} onClick={() => run(() => unblockSlots(toUnblock))}>
              Quitar bloqueo
            </button>
          </div>
        ) : null}
        {message ? (
          <p role="status" className="mt-3 text-sm text-stone-700">
            {message}
          </p>
        ) : null}
      </aside>
    </div>
  );
}

function CellDetail({ cell, canMove, unavailable }: { cell: MapCell; canMove: boolean; unavailable: string[] }) {
  return (
    <div className="mt-2 text-sm leading-6">
      <p className="font-mono text-lg font-semibold">{cell.id}</p>
      <p>{formatLocation(cell.id)}</p>
      <p className="capitalize">{cell.shared ? "Sobrante de empaque" : cell.state}</p>
      {cell.productCode ? (
        <p>
          {cell.productCode} · {cell.units} unidades
        </p>
      ) : null}
      {cell.allergen ? <p><AllergenMark /></p> : null}
      {cell.shares && cell.shares.length > 0 ? (
        <div className="mt-2 grid gap-1">
          <p className="font-medium">También en este casillero</p>
          {cell.shares.map((share) => (
            <p key={share.stockId}>
              {share.companera ? "Misma paleta" : "Sobrante"} · {share.productCode} · {share.productName} · {share.units} unidades
              {share.allergen ? " · Alérgeno" : ""}
            </p>
          ))}
        </div>
      ) : null}
      {cell.reason ? <p>Motivo: {cell.reason}</p> : null}
      <Link className="mt-2 inline-block font-semibold text-copper hover:underline" href={`/mapa/historial/${cell.id}`}>
        Ver historico
      </Link>
      {canMove && cell.state === "ocupado" && cell.stockId && cell.lotId ? (
        <MovePallet stockId={cell.stockId} lotId={cell.lotId} unavailable={unavailable} label="Mover esta paleta" />
      ) : null}
    </div>
  );
}

function chunk<T>(items: T[], size: number) {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}

function depthNumbers() {
  return chunk(
    Array.from({ length: 42 }, (_, index) => String(index + 1).padStart(2, "0")),
    6,
  );
}

function levelHint(level: Level) {
  if (level === "D") return "arriba";
  if (level === "A") return "piso";
  return "\u00a0";
}

function markClass(pressed: boolean, current: boolean) {
  if (pressed) return "shadow-[inset_0_0_0_2px_#e30613]";
  if (current) return "shadow-[inset_0_0_0_2px_#071422]";
  return "";
}

function cellTitle(cell: MapCell) {
  if (cell.state === "ocupado") {
    const extra = cell.shares && cell.shares.length > 0 ? `, junto con ${cell.shares.map((share) => share.productCode).join(", ")}` : "";
    return `${cell.id}, ${cell.shared ? "sobrante de empaque" : "ocupado"}, lote ${cell.lotId}, ${cell.productCode}${cell.allergen ? ", alérgeno" : ""}${extra}`;
  }
  if (cell.state === "bloqueado") return `${cell.id}, bloqueado, ${cell.reason}`;
  return `${cell.id}, libre`;
}

function cellClass(cell: MapCell) {
  if (cell.state === "libre") return "bg-[#e7eef4]";
  if (cell.state === "bloqueado") return "cell-blocked";
  if (cell.status === "vencido") return "bg-[#9f0a14]";
  if (cell.status === "por-vencer") return "bg-[#ef8d2a]";
  return "bg-[#f5c518]";
}
