"use client";

import { useActionState, useEffect, useState } from "react";
import { eliminarLote } from "@/app/actions";
import { formatInt, formatLocation } from "@/lib/format";

export type ResumenEliminacion = {
  lotId: string;
  loteVisible: string;
  paletas: number;
  ubicaciones: string[];
  casilleros: number;
  paletasPasillo: number;
  salidasPendientes: number;
  etiquetasParciales: number;
  movimientos: number;
  impresiones: number;
  otrosLotes: { nombre: string; ubicaciones: string[] }[];
};

function cuenta(n: number, uno: string, varios: string) {
  return `${formatInt(n)} ${n === 1 ? uno : varios}`;
}

function textoPaletas(resumen: ResumenEliminacion) {
  if (resumen.paletas === 0) return "El lote no tiene paletas con saldo.";
  const base = resumen.paletas === 1 ? "Se borra 1 paleta" : `Se borran ${formatInt(resumen.paletas)} paletas`;
  const partes = [
    resumen.casilleros ? (resumen.casilleros === 1 ? "se libera 1 casillero" : `se liberan ${formatInt(resumen.casilleros)} casilleros`) : "",
    resumen.paletasPasillo ? `${formatInt(resumen.paletasPasillo)} en el pasillo` : "",
  ].filter(Boolean);
  return `${base}${partes.length ? ` (${partes.join("; ")})` : ""}.`;
}

export function EliminarLote({ resumen }: { resumen: ResumenEliminacion }) {
  const [abierto, setAbierto] = useState(false);
  const [paso, setPaso] = useState<"aviso" | "confirmar">("aviso");
  const [lote, setLote] = useState("");
  const [motivo, setMotivo] = useState("");
  const [state, action, pending] = useActionState(eliminarLote, null);

  useEffect(() => {
    if (!abierto) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) setAbierto(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [abierto, pending]);

  const abrir = () => {
    setPaso("aviso");
    setLote("");
    setMotivo("");
    setAbierto(true);
  };
  const coincide = lote.trim().toUpperCase() === resumen.loteVisible.toUpperCase();
  const listo = coincide && motivo.trim().length >= 5;

  return (
    <>
      <button type="button" className="btn-danger w-full sm:w-auto" onClick={abrir}>
        Eliminar lote
      </button>
      {abierto ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#071422]/60 p-4" onClick={() => !pending && setAbierto(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="eliminar-lote-titulo"
            className="grid max-h-[90vh] w-full max-w-lg gap-3 overflow-y-auto rounded-xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="eliminar-lote-titulo" className="text-lg font-semibold">
              Eliminar el lote <span className="break-all font-mono">{resumen.loteVisible}</span>
            </h2>
            {paso === "aviso" ? (
              <>
                <p className="text-sm leading-6 text-stone-700">Esto no se puede deshacer. Al eliminar el lote pasa lo siguiente:</p>
                <ul className="grid list-disc gap-1.5 pl-5 text-sm leading-6 text-stone-800">
                  <li>{textoPaletas(resumen)}</li>
                  <li>Las planillas, etiquetas y QR impresos de este lote dejan de servir.</li>
                  {resumen.salidasPendientes ? <li>Se cancelan {cuenta(resumen.salidasPendientes, "salida pendiente", "salidas pendientes")} en la bandeja de Calidad.</li> : null}
                  {resumen.etiquetasParciales ? <li>Se anulan {cuenta(resumen.etiquetasParciales, "planilla de salida parcial", "planillas de salidas parciales")}.</li> : null}
                  <li>
                    Se borra todo su historial ({cuenta(resumen.movimientos, "movimiento", "movimientos")}): entradas, salidas y cambios de ubicación. Deja de aparecer en el historial de salidas, en los reportes y en el
                    historial de cada casillero.
                  </li>
                  {resumen.impresiones ? <li>Se borra su registro de impresiones ({cuenta(resumen.impresiones, "impresión", "impresiones")}).</li> : null}
                  <li>El inventario disponible y la ocupación de los racks bajan en lo que tenía este lote.</li>
                  <li>Se conservan el producto, el proveedor, los otros lotes y los bloqueos de casilleros.</li>
                  <li>Queda un registro en Movimientos con quién lo eliminó, cuándo y el motivo.</li>
                </ul>
                {resumen.otrosLotes.length ? (
                  <div className="rounded-md border border-[#8a6a10] bg-[#fbf6e8] px-3 py-2 text-sm leading-6 text-[#5c4810]">
                    <p className="font-semibold">Hay material de otros lotes en la misma paleta o casillero. Ese material se queda donde está:</p>
                    <ul className="mt-1 grid gap-1">
                      {resumen.otrosLotes.map((otro) => (
                        <li key={otro.nombre} className="break-words">
                          {otro.nombre} — {otro.ubicaciones.map(formatLocation).join("; ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" className="btn-quiet" onClick={() => setAbierto(false)}>
                    Cancelar
                  </button>
                  <button type="button" className="btn-danger" onClick={() => setPaso("confirmar")}>
                    Sí, estoy seguro
                  </button>
                </div>
              </>
            ) : (
              <form action={action} className="grid gap-3">
                <input type="hidden" name="lotId" value={resumen.lotId} />
                <p className="text-sm leading-6 text-stone-700">Para eliminarlo definitivamente escribe el número de lote y el motivo.</p>
                <label className="text-sm font-medium">
                  Número de lote <span className="font-mono">{resumen.loteVisible}</span>
                  <input
                    className="field font-mono"
                    name="confirmacion"
                    autoComplete="off"
                    autoFocus
                    value={lote}
                    onChange={(event) => setLote(event.target.value)}
                    aria-invalid={lote.trim() !== "" && !coincide}
                  />
                </label>
                {lote.trim() !== "" && !coincide ? <p className="-mt-2 text-sm text-red-900">El número no coincide con el lote.</p> : null}
                <label className="text-sm font-medium">
                  Motivo
                  <textarea className="field min-h-24" name="motivo" maxLength={300} value={motivo} onChange={(event) => setMotivo(event.target.value)} />
                </label>
                {state?.error ? (
                  <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                    {state.error}
                  </p>
                ) : null}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" className="btn-quiet" disabled={pending} onClick={() => setPaso("aviso")}>
                    Volver
                  </button>
                  <button type="submit" className="btn-danger" disabled={!listo || pending}>
                    {pending ? "Eliminando…" : "Eliminar definitivamente"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
