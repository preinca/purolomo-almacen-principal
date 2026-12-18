"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AllergenMark } from "@/components/allergen-mark";
import { FefoExit } from "@/components/fefo-exit";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatLocation, formatPiezas, formatQty } from "@/lib/format";
import type { LotStatus, Measure } from "@/lib/types";

const POR_PAGINA = 10;

export type PaletaSalida = {
  stockId: string;
  lotId: string;
  locationId: string;
  units: number;
  weight: number;
  weightPerUnit: number;
  reserved: boolean;
  expiresAt: string;
  expired: boolean;
  priority: number | null;
  status: LotStatus;
  productId: string;
  productCode: string;
  productName: string;
  unit: string;
  allergen: boolean;
  shared: boolean;
  measure: Measure;
  retenido?: boolean;
  recommended: boolean;
};

export function SalidaFefo({
  destino,
  opera,
  titulo,
  lista,
  casilleros,
}: {
  destino: string;
  opera: boolean;
  titulo: string;
  lista: PaletaSalida[];
  casilleros: PaletaSalida[];
}) {
  const [pagina, setPagina] = useState(1);
  const [codigo, setCodigo] = useState("");
  const [consulta, setConsulta] = useState("");
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const desde = (actual - 1) * POR_PAGINA;
  const visibles = lista.slice(desde, desde + POR_PAGINA);
  const encontradas = useMemo(() => buscarCasillero(casilleros, consulta), [casilleros, consulta]);

  const hasta = desde + visibles.length;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section className="grid min-w-0 gap-3 lg:col-start-1 lg:row-start-1">
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          {lista.length > 0 ? (
            <p className="mt-1 text-sm text-stone-600">
              {lista.length > POR_PAGINA
                ? `${desde + 1}–${hasta} de ${lista.length}, de la más próxima a vencer hacia adelante.`
                : "Las más próximas a vencer."}
            </p>
          ) : null}
        </div>
        {lista.length === 0 ? (
          <p className="panel text-sm text-stone-700">No hay saldo vigente para despachar.</p>
        ) : (
          visibles.map((row) => <Tarjeta key={row.stockId} row={row} />)
        )}
        {paginas > 1 ? (
          <nav aria-label="Páginas de la lista FEFO" className="flex flex-wrap gap-1">
            {Array.from({ length: paginas }, (_, index) => index + 1).map((numero) => (
              <button
                key={numero}
                type="button"
                aria-current={numero === actual ? "page" : undefined}
                className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-semibold ${numero === actual ? "bg-copper text-white" : "border border-line bg-white text-ink hover:bg-[#f4f4f4]"}`}
                onClick={() => setPagina(numero)}
              >
                {numero}
              </button>
            ))}
          </nav>
        ) : null}
      </section>
      <section className="panel grid gap-3 lg:sticky lg:top-16 lg:col-start-2 lg:row-start-1">
        <div>
          <h2 className="font-semibold">Buscar paleta por casillero</h2>
          <p className="mt-1 text-sm text-stone-600">Escribe el código del casillero, por ejemplo 14C08, y desde aquí envías la salida.</p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setConsulta(codigo);
          }}
        >
          <label className="min-w-36 flex-1 text-sm font-medium">
            Código del casillero
            <input
              className="field font-mono uppercase"
              value={codigo}
              onChange={(event) => setCodigo(event.target.value.toUpperCase())}
              placeholder="14C08"
              aria-label="Código del casillero"
              autoComplete="off"
            />
          </label>
          <button className="btn" type="submit" disabled={codigo.trim() === ""}>
            Buscar
          </button>
        </form>
        {consulta.trim() === "" ? null : encontradas.length === 0 ? (
          <p className="text-sm text-stone-700">No hay una paleta en {normalizarCasillero(consulta)}.</p>
        ) : (
          encontradas.map((row) => (
            <div key={row.stockId} className="grid gap-2 rounded-lg border border-line bg-paper p-3">
              <Tarjeta row={row} anidada />
              {opera ? <SalidaDe row={row} destino={destino} /> : null}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function Tarjeta({ row, anidada = false }: { row: PaletaSalida; anidada?: boolean }) {
  return (
    <article className={anidada ? "grid gap-0.5" : `rounded-xl border border-line bg-card px-3 py-2.5 ${row.priority === 1 ? "ring-2 ring-orange-300" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">{row.priority === 1 ? "Primero" : row.priority ? `${row.priority}°` : "Vencida"}</p>
        <p className="text-right text-xs tabular-nums">
          {formatPiezas(row.units)} {row.unit}
          <span className="mt-0.5 block text-stone-600">{formatQty(row.weight, row.measure)}</span>
        </p>
      </div>
      <p className="mt-1 text-sm font-semibold leading-snug">
        {row.productCode} · {row.productName}
        {row.allergen ? <span className="ml-2 align-middle"><AllergenMark /></span> : null}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
        <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${row.lotId}`}>
          {row.lotId}
        </Link>
        <span className="font-mono font-semibold">{row.locationId}</span>
      </p>
      <p className="mt-0.5 text-xs text-stone-600">
        {row.shared ? "Sobrante · comparte casillero. " : ""}
        {formatLocation(row.locationId)} · vence {formatDate(row.expiresAt)} · {expiryPhrase(row.expiresAt)}
      </p>
    </article>
  );
}

function SalidaDe({ row, destino }: { row: PaletaSalida; destino: string }) {
  if (row.retenido) return <p className="text-sm text-stone-700">Este lote está retenido. Solo puede salir con destino de descarte.</p>;
  if (row.expired) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-blocked">
        Este lote está vencido y no se despacha.
        <StatusPill status="vencido" />
      </p>
    );
  }
  if (row.units <= 0) return <p className="text-sm text-stone-600">Esta paleta espera en la bandeja de salida.</p>;
  return (
    <div className="grid gap-2">
      {!row.recommended ? <p className="text-sm text-[#8a6a10]">FEFO recomienda otra paleta de esta materia prima antes. Explica por qué se despacha esta.</p> : null}
      {row.reserved ? <p className="text-sm text-stone-600">Parte de esta paleta ya espera en la bandeja.</p> : null}
      <FefoExit
        destino={destino}
        productId={row.productId}
        stockId={row.stockId}
        lotId={row.lotId}
        maxCantidad={row.weight}
        maxPiezas={row.units}
        cada={row.weightPerUnit}
        unit={row.unit}
        measure={row.measure}
        fueraDeFefo={!row.recommended}
      />
    </div>
  );
}

function buscarCasillero(filas: PaletaSalida[], consulta: string) {
  const codigo = normalizarCasillero(consulta);
  if (!codigo) return [];
  return filas.filter((fila) => fila.locationId.toUpperCase() === codigo);
}

function normalizarCasillero(value: string) {
  const limpio = value.trim().toUpperCase().replace(/\s+/g, "");
  if (limpio === "PASILLO" || /^PASILLO-[1-9]$/.test(limpio)) return limpio;
  const match = /^(\d{1,2})([ABCD])(\d{1,2})$/.exec(limpio);
  if (!match) return limpio;
  return `${match[1].padStart(2, "0")}${match[2]}${match[3].padStart(2, "0")}`;
}
