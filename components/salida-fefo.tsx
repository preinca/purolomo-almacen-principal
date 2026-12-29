"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AllergenMark } from "@/components/allergen-mark";
import { FefoExit } from "@/components/fefo-exit";
import { StatusPill } from "@/components/status-pill";
import { cifrasPaleta, expiryPhrase, formatDate, formatInt, formatLocation, formatPiezas, formatQty } from "@/lib/format";
import type { LotStatus, Measure } from "@/lib/types";
import { esPasillo, etiquetaPasillo } from "@/lib/warehouse";

const POR_PAGINA = 10;
const PAGINAS_VISIBLES = 3;
const botonPagina = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-semibold";
const botonPaginaLibre = `${botonPagina} border border-line bg-white text-ink hover:bg-[#f4f4f4] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-white`;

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
  pallet?: number | null;
  grupoId?: string | null;
  comparteCasillero?: boolean;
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
  const primeraPagina = Math.max(1, Math.min(actual - 1, paginas - PAGINAS_VISIBLES + 1));
  const numerosPagina = Array.from({ length: Math.min(PAGINAS_VISIBLES, paginas) }, (_, index) => primeraPagina + index);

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
          <nav aria-label="Páginas de la lista FEFO" className="flex flex-wrap items-center gap-1">
            <button type="button" aria-label="Página anterior" className={botonPaginaLibre} disabled={actual === 1} onClick={() => setPagina(actual - 1)}>
              <Flecha atras />
            </button>
            {numerosPagina.map((numero) => (
              <button
                key={numero}
                type="button"
                aria-current={numero === actual ? "page" : undefined}
                className={numero === actual ? `${botonPagina} bg-copper text-white` : botonPaginaLibre}
                onClick={() => setPagina(numero)}
              >
                {numero}
              </button>
            ))}
            <button type="button" aria-label="Página siguiente" className={botonPaginaLibre} disabled={actual === paginas} onClick={() => setPagina(actual + 1)}>
              <Flecha />
            </button>
            <span className="ml-2 text-sm tabular-nums text-stone-600">
              Página {formatInt(actual)} de {formatInt(paginas)}
            </span>
          </nav>
        ) : null}
      </section>
      <section className="panel grid gap-3 lg:sticky lg:top-16 lg:col-start-2 lg:row-start-1">
        <div>
          <h2 className="font-semibold">Buscar paleta por casillero</h2>
          <p className="mt-1 text-sm text-stone-600">Escribe el código del casillero, por ejemplo 14C08, o el pasillo, por ejemplo Pasillo 9, y desde aquí envías la salida.</p>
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
              placeholder="14C08 o PASILLO 9"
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
        ) : esPasillo(normalizarCasillero(consulta)) ? (
          <PasilloSalida key={normalizarCasillero(consulta)} filas={encontradas} destino={destino} opera={opera} />
        ) : (
          encontradas.map((row) => (
            <div key={row.stockId} className={`grid gap-2 rounded-lg border border-line p-3 ${enBandeja(row) ? "bg-stone-200" : "bg-paper"}`}>
              <Tarjeta row={row} anidada />
              {opera ? <SalidaDe row={row} destino={destino} /> : null}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function Flecha({ atras = false }: { atras?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d={atras ? "M12 4l-6 6 6 6" : "M8 4l6 6-6 6"} />
    </svg>
  );
}

function enBandeja(row: PaletaSalida) {
  return row.reserved && !row.expired;
}

function Tarjeta({ row, anidada = false }: { row: PaletaSalida; anidada?: boolean }) {
  const bandeja = enBandeja(row);
  return (
    <article
      className={
        anidada
          ? `grid gap-0.5 ${bandeja ? "text-stone-600" : ""}`
          : bandeja
            ? "rounded-xl border border-stone-300 bg-stone-200 px-3 py-2.5 text-stone-600"
            : `rounded-xl border border-line bg-card px-3 py-2.5 ${row.priority === 1 ? "ring-2 ring-orange-300" : ""}`
      }
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-xs font-semibold uppercase tracking-wide ${bandeja ? "text-stone-600" : "text-orange-800"}`}>
          {bandeja ? "En bandeja" : row.priority === 1 ? "Primero" : row.priority ? `${row.priority}°` : "Vencida"}
        </p>
        <p className="text-right text-xs tabular-nums">
          {formatPiezas(row.units)} {row.unit}
          <span className="mt-0.5 block text-stone-600">{formatQty(row.weight, row.measure)}</span>
        </p>
      </div>
      <p className="mt-1 text-sm font-semibold leading-snug">
        {row.productCode} · {row.productName}
        {row.allergen ? <span className={`ml-2 align-middle ${bandeja ? "grayscale" : ""}`}><AllergenMark /></span> : null}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
        <Link className={`font-mono font-semibold hover:underline ${bandeja ? "text-stone-600" : "text-copper"}`} href={`/inventario/${row.lotId}`}>
          {row.lotId}
        </Link>
        <span className="font-mono font-semibold">{row.locationId}</span>
        {row.pallet != null ? <span className="font-mono text-stone-600">Paleta {cifrasPaleta(row.pallet)}</span> : null}
      </p>
      <p className="mt-0.5 text-xs text-stone-600">
        {row.shared ? "Sobrante · comparte casillero. " : ""}
        {formatLocation(row.locationId)} · vence {formatDate(row.expiresAt)} · {expiryPhrase(row.expiresAt)}
      </p>
      {bandeja ? <p className="mt-1 text-sm font-medium text-stone-600">Se encuentra en la bandeja de salida.</p> : null}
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
  return (
    <div className="grid gap-2">
      <FefoExit
        aviso={
          <>
            {!row.recommended ? <p className="text-sm text-[#8a6a10]">FEFO recomienda otra paleta de esta materia prima antes. Explica por qué se despacha esta.</p> : null}
            {row.reserved ? <p className="text-sm text-stone-600">Parte de esta paleta ya espera en la bandeja. Puedes enviar el saldo que queda.</p> : null}
          </>
        }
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
        comparteCasillero={row.comparteCasillero}
      />
    </div>
  );
}

function buscarCasillero(filas: PaletaSalida[], consulta: string) {
  const codigo = normalizarCasillero(consulta);
  if (!codigo) return [];
  return filas.filter((fila) => fila.locationId.toUpperCase() === codigo);
}

function PasilloSalida({ filas, destino, opera }: { filas: PaletaSalida[]; destino: string; opera: boolean }) {
  const [filtro, setFiltro] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const consulta = fold(filtro.trim());
  const visibles = consulta
    ? filas.filter((fila) => {
        const numero = fila.pallet != null ? `${cifrasPaleta(fila.pallet)} ${fila.pallet}` : fila.shared ? "sobrante" : "";
        return fold(`${fila.lotId} ${fila.productCode} ${fila.productName} ${numero}`).includes(consulta);
      })
    : filas;
  const lotes: { lotId: string; filas: PaletaSalida[] }[] = [];
  for (const fila of visibles) {
    const grupo = lotes.find((item) => item.lotId === fila.lotId);
    if (grupo) grupo.filas.push(fila);
    else lotes.push({ lotId: fila.lotId, filas: [fila] });
  }
  const companeras = (fila: PaletaSalida) =>
    fila.grupoId ? filas.filter((otra) => otra.stockId !== fila.stockId && otra.grupoId === fila.grupoId) : [];

  return (
    <div className="grid gap-3">
      <p className="text-sm text-stone-700">
        {formatInt(filas.length)} {filas.length === 1 ? "paleta" : "paletas"} en {etiquetaPasillo(filas[0]?.locationId ?? "")}, agrupadas por lote en orden FEFO. Elige la paleta que sale.
      </p>
      <label className="text-sm font-medium">
        Filtrar
        <input
          className="field"
          value={filtro}
          onChange={(event) => setFiltro(event.target.value)}
          placeholder="Lote, código, nombre o número de paleta"
          autoComplete="off"
        />
      </label>
      {lotes.length === 0 ? <p className="text-sm text-stone-700">Ninguna paleta del pasillo coincide.</p> : null}
      {lotes.map((lote) => {
        const primera = lote.filas[0];
        return (
          <section key={lote.lotId} className="grid gap-2 rounded-lg border border-line bg-paper p-3">
            <div>
              <p className="text-sm font-semibold leading-snug">
                {primera.productCode} · {primera.productName}
                {primera.allergen ? <span className="ml-2 align-middle"><AllergenMark /></span> : null}
              </p>
              <p className="mt-0.5 text-xs text-stone-600">
                Lote <span className="font-mono font-semibold text-ink">{lote.lotId}</span> · vence {formatDate(primera.expiresAt)} · {formatInt(lote.filas.length)} {lote.filas.length === 1 ? "paleta" : "paletas"}
              </p>
            </div>
            <div className="grid gap-1.5">
              {lote.filas.map((fila) => {
                const elegida = abierta === fila.stockId;
                const juntas = companeras(fila);
                return (
                  <div key={fila.stockId} className={`grid gap-2 rounded-md ${elegida ? "border border-copper bg-white p-2" : ""}`}>
                    <button
                      type="button"
                      aria-expanded={elegida}
                      className={`flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md px-3 py-2 text-left text-sm ${elegida ? "bg-copper text-white" : enBandeja(fila) ? "bg-stone-200 text-stone-600 hover:bg-stone-300" : "bg-[#e7eef4] text-ink hover:bg-[#d5e3ef]"}`}
                      onClick={() => setAbierta(elegida ? null : fila.stockId)}
                    >
                      <span className="font-mono font-semibold">
                        {fila.shared ? "Sobrante" : fila.pallet != null ? `Paleta ${cifrasPaleta(fila.pallet)}` : "Paleta"}
                        {fila.priority != null ? <span className="ml-2 font-sans text-xs font-normal">{fila.priority === 1 ? "Primero FEFO" : `${fila.priority}° FEFO`}</span> : null}
                        {enBandeja(fila) ? <span className="ml-2 font-sans text-xs font-normal">En bandeja de salida</span> : null}
                      </span>
                      <span className="tabular-nums">
                        {formatPiezas(fila.units)} {fila.unit} · {formatQty(fila.weight, fila.measure)}
                      </span>
                    </button>
                    {juntas.length > 0 ? (
                      <p className="px-1 text-xs text-stone-600">
                        Va en la misma paleta con {juntas.map((otra) => `${otra.productCode} lote ${otra.lotId}`).join(", ")}.
                      </p>
                    ) : null}
                    {elegida ? (
                      <div className="grid gap-2 px-1">
                        <Tarjeta row={fila} anidada />
                        {opera ? <SalidaDe row={fila} destino={destino} /> : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function normalizarCasillero(value: string) {
  const limpio = value.trim().toUpperCase().replace(/\s+/g, "");
  if (limpio === "PASILLO" || /^PASILLO-[1-9]$/.test(limpio)) return limpio;
  const pasillo = /^(?:PASILLO|P)-?([1-9])$/.exec(limpio);
  if (pasillo) return `PASILLO-${pasillo[1]}`;
  const match = /^(\d{1,2})([ABCD])(\d{1,2})$/.exec(limpio);
  if (!match) return limpio;
  return `${match[1].padStart(2, "0")}${match[2]}${match[3].padStart(2, "0")}`;
}
