"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { AvisoPasillo } from "@/lib/types";

function texto(aviso: AvisoPasillo) {
  const donde = aviso.pasillos.length === 1 ? `el ${aviso.pasillos[0]}` : aviso.pasillos.map((item) => `el ${item}`).join(" y ");
  if (aviso.paletas === 1) return `El lote ${aviso.lotId} está en ${donde}.`;
  return `El lote ${aviso.lotId} tiene ${aviso.paletas} paletas en ${donde}.`;
}

export function AvisosPasillo({ avisos }: { avisos: AvisoPasillo[] }) {
  const panelId = useId();
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setAbierto(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto]);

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
        {avisos.length > 0 ? (
          <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-[#9f0a14] px-1.5 text-[11px] font-semibold text-white">
            {avisos.length}
          </span>
        ) : null}
      </button>
      {abierto ? (
        <div id={panelId} role="region" aria-label="Avisos del pasillo" className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-white p-3 shadow-lg">
          {avisos.length === 0 ? (
            <p className="text-sm leading-6 text-stone-600">No hay lotes en el pasillo.</p>
          ) : (
            <ul className="grid gap-3">
              {avisos.map((aviso) => (
                <li key={aviso.lotId} className="text-sm leading-6">
                  <p>{texto(aviso)}</p>
                  {aviso.productName ? <p className="text-stone-600">{aviso.productCode} · {aviso.productName}</p> : null}
                  <Link href={`/inventario/${encodeURIComponent(aviso.lotId)}`} className="font-semibold text-copper hover:underline" onClick={() => setAbierto(false)}>
                    Ordenar en un rack
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
