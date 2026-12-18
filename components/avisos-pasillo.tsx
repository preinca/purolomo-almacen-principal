"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ordenarPasillo, prepararOrdenPasillo } from "@/app/actions";
import { LocationPicker } from "@/components/location-picker";
import type { AvisoMovimiento, AvisoPasillo } from "@/lib/types";

function texto(aviso: AvisoPasillo) {
  const donde = aviso.pasillos.length === 1 ? `el ${aviso.pasillos[0]}` : aviso.pasillos.map((item) => `el ${item}`).join(" y ");
  if (aviso.paletas === 1) return `El lote ${aviso.lotId} está en ${donde}.`;
  return `El lote ${aviso.lotId} tiene ${aviso.paletas} paletas en ${donde}.`;
}

function textoMovimiento(aviso: AvisoMovimiento) {
  if (aviso.intercambio) return `El usuario ${aviso.usuario} realizó un intercambio entre las paletas de ${aviso.desde} y ${aviso.hasta}.`;
  return `El usuario ${aviso.usuario} realizó un movimiento de ${aviso.desde} a ${aviso.hasta}.`;
}

export function AvisosPasillo({
  avisos,
  movimientos,
  puedeOrdenar,
}: {
  avisos: AvisoPasillo[];
  movimientos: AvisoMovimiento[];
  puedeOrdenar: boolean;
}) {
  const panelId = useId();
  const [abierto, setAbierto] = useState(false);
  const [picker, setPicker] = useState(false);
  const [lote, setLote] = useState<string | null>(null);
  const [paletas, setPaletas] = useState(0);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [altoLista, setAltoLista] = useState<number | null>(null);
  const guardando = useRef(false);
  const listaRef = useRef<HTMLUListElement>(null);

  useLayoutEffect(() => {
    if (!abierto) return;
    const lista = listaRef.current;
    const items = lista ? [...lista.children].filter((node): node is HTMLElement => node instanceof HTMLElement) : [];
    if (!lista || items.length <= 4) {
      setAltoLista(null);
      return;
    }
    const top = items[0].getBoundingClientRect().top;
    const bottom = items[3].getBoundingClientRect().bottom;
    const alto = Math.ceil(bottom - top);
    setAltoLista((actual) => (actual === alto ? actual : alto));
  }, [abierto, avisos, movimientos]);

  useEffect(() => {
    if (!abierto) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setAbierto(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto]);

  async function abrir(lotId: string) {
    setError(null);
    setMensaje(null);
    setBusy(true);
    const data = await prepararOrdenPasillo(lotId);
    setBusy(false);
    if (!data.ok) {
      setError(data.error);
      return;
    }
    setLote(lotId);
    setPaletas(data.paletas);
    setUnavailable(data.unavailable);
    setElegidas([]);
    setAbierto(false);
    setPicker(true);
  }

  async function guardar(ids: string[]) {
    if (!lote || guardando.current) return;
    if (ids.length === 0) {
      setError("No hay casilleros libres para esas paletas.");
      return;
    }
    guardando.current = true;
    setBusy(true);
    setError(null);
    const result = await ordenarPasillo(lote, ids);
    guardando.current = false;
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPicker(false);
    setMensaje(result.message);
    setAbierto(true);
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="relative h-8 rounded-lg border border-line bg-white px-2.5 text-sm font-medium hover:bg-[#f4f4f4]"
        aria-expanded={abierto}
        aria-controls={panelId}
        onClick={() => setAbierto((value) => !value)}
      >
        Avisos
        {avisos.length + movimientos.length > 0 ? (
          <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[#9f0a14] px-1.5 text-[11px] font-semibold text-white">
            {avisos.length + movimientos.length}
          </span>
        ) : null}
      </button>
      {abierto ? (
        <div id={panelId} role="region" aria-label="Avisos del pasillo" className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-white p-3 shadow-lg">
          {mensaje ? <p className="mb-3 rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm leading-6 text-[#143d2c]">{mensaje}</p> : null}
          {error && !picker ? <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950">{error}</p> : null}
          {avisos.length + movimientos.length === 0 ? (
            <p className="text-sm leading-6 text-stone-600">No hay avisos.</p>
          ) : (
            <ul
              ref={listaRef}
              className="grid gap-3 overflow-y-auto overscroll-contain pr-1 [scrollbar-gutter:stable]"
              style={altoLista ? { maxHeight: altoLista } : undefined}
            >
              {movimientos.map((aviso) => (
                <li key={aviso.id} className="text-sm leading-6">
                  <p>{textoMovimiento(aviso)}</p>
                </li>
              ))}
              {avisos.map((aviso) => (
                <li key={aviso.lotId} className="text-sm leading-6">
                  <p>{texto(aviso)}</p>
                  {aviso.productName ? <p className="text-stone-600">{aviso.productCode} · {aviso.productName}</p> : null}
                  {aviso.retenido ? (
                    <p className="text-stone-600">Retenido. No se ordena hasta que el administrador libere el lote.</p>
                  ) : puedeOrdenar ? (
                    <button type="button" className="font-semibold text-copper hover:underline disabled:opacity-50" disabled={busy} onClick={() => abrir(aviso.lotId)}>
                      Ordenar en un rack
                    </button>
                  ) : (
                    <Link href={`/inventario/${encodeURIComponent(aviso.lotId)}`} className="font-semibold text-copper hover:underline" onClick={() => setAbierto(false)}>
                      Ver lote
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      <LocationPicker
        open={picker}
        sinPasillo
        busy={busy}
        palletTotal={paletas}
        unavailable={unavailable}
        value={elegidas}
        notice={lote ? `Lote ${lote}. Las paletas salen del pasillo en el orden de su número.` : null}
        alerta={error}
        onChange={setElegidas}
        onFill={(ids) => guardar(ids)}
        onListo={(ids) => guardar(ids)}
        onClose={() => {
          if (busy) return;
          setPicker(false);
          setError(null);
        }}
      />
    </div>
  );
}
