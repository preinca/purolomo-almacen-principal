"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatPiezas, formatQty, formatLocation, formatWhen } from "@/lib/format";
import type { SlotNotice, SlotStay } from "@/lib/types";

function monthName(value: string) {
  const [year, month] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Intl.DateTimeFormat("es-VE", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
}

export function SlotHistory({ stays, notices }: { stays: SlotStay[]; notices: SlotNotice[] }) {
  const [month, setMonth] = useState("");
  const months = useMemo(() => {
    const keys = new Set<string>();
    for (const stay of stays) for (const key of stay.months) keys.add(key);
    for (const notice of notices) keys.add(notice.month);
    return [...keys].sort((a, b) => b.localeCompare(a));
  }, [stays, notices]);
  const visibleStays = month ? stays.filter((stay) => stay.months.includes(month)) : stays;
  const visibleNotices = month ? notices.filter((notice) => notice.month === month) : notices;
  const empty = stays.length === 0 && notices.length === 0;

  return (
    <div className="grid gap-4">
      <label className="block max-w-xs text-sm font-medium">
        Buscar por mes
        <input className="field" type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
      </label>
      {month ? (
        <p className="text-sm text-stone-700">
          Mostrando {monthName(month)}.{" "}
          <button type="button" className="font-semibold text-copper hover:underline" onClick={() => setMonth("")}>
            Ver todos los meses
          </button>
        </p>
      ) : null}
      {empty ? (
        <p className="panel text-sm">Este casillero todavía no tiene movimientos.</p>
      ) : visibleStays.length === 0 && visibleNotices.length === 0 ? (
        <p className="panel text-sm">En {monthName(month)} no pasó materia prima por este casillero.</p>
      ) : (
        <div className="grid gap-3">
          {visibleStays.map((stay) => (
            <article key={stay.key} className="panel text-sm leading-6">
              <p className="font-semibold">
                {stay.productCode ? `${stay.productCode} · ` : ""}
                {stay.productName}
              </p>
              <p>
                Lote{" "}
                <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${stay.lotId}`}>
                  {stay.lotId}
                </Link>
                {stay.palletLabel ? ` · Paleta ${stay.palletLabel}` : ""}
              </p>
              <p className="tabular-nums">
                {formatPiezas(stay.units)} {stay.unit} · {formatQty(stay.weight, stay.measure)}
                {stay.documentRef ? ` · Proveedor ${stay.documentRef}` : ""}
              </p>
              {stay.knownArrival ? (
                <p>
                  Llegó el {formatWhen(stay.arrivedAt)}
                  {stay.arrival === "reubicacion"
                    ? ` reubicado desde ${stay.fromLocation ? formatLocation(stay.fromLocation) : "otro lugar"}.`
                    : " por recepción."}
                </p>
              ) : (
                <p>La entrada de este lote no quedó registrada en este casillero.</p>
              )}
              {stay.steps.map((step, index) => (
                <p key={`${step.createdAt}-${index}`}>
                  {formatWhen(step.createdAt)}
                  {step.kind === "reubicacion"
                    ? ` · Se reubicó en ${step.toLocation ? formatLocation(step.toLocation) : "otro casillero"} · ${formatPiezas(step.units)} ${stay.unit} · ${formatQty(step.weight, stay.measure)}.`
                    : step.freed
                      ? ` · ${step.sigueOcupada ? "Salió el saldo y el casillero siguió ocupado por otro material" : "Salió el saldo y el casillero quedó libre"} · ${formatPiezas(step.units)} ${stay.unit} · ${formatQty(step.weight, stay.measure)}.`
                      : ` · Salida parcial · ${formatPiezas(step.units)} ${stay.unit} · ${formatQty(step.weight, stay.measure)}. Quedó saldo.`}
                </p>
              ))}
              <p className="font-semibold">
                {stay.status === "presente"
                  ? "Sigue en este casillero."
                  : stay.status === "reubicada"
                    ? `Quedó reubicado${stay.leftTo ? ` en ${formatLocation(stay.leftTo)}` : ""}.`
                    : stay.steps.at(-1)?.sigueOcupada
                      ? "El material salió y el casillero siguió ocupado por otro material."
                      : "La materia prima salió y el casillero quedó libre."}
              </p>
            </article>
          ))}
          {visibleNotices.map((notice) => (
            <article key={notice.id} className="panel text-sm leading-6">
              <p className="font-semibold">{notice.kind === "bloqueo" ? "Bloqueo" : "Desbloqueo"}</p>
              <p>{formatWhen(notice.createdAt)}</p>
              {notice.note ? <p>{notice.note}</p> : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
