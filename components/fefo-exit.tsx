"use client";

import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { dispatchStock, type TrayState } from "@/app/actions";
import { etiquetaSalida, formatPiezas, formatQty, nombrePieza } from "@/lib/format";
import type { Measure } from "@/lib/types";

export function FefoExit({
  destino,
  productId,
  stockId,
  lotId,
  maxCantidad,
  maxPiezas,
  cada,
  unit,
  measure,
  fueraDeFefo,
  aviso,
  comparteCasillero = false,
}: {
  aviso?: ReactNode;
  comparteCasillero?: boolean;
  destino: string;
  productId: string;
  stockId: string;
  lotId: string;
  maxCantidad: number;
  maxPiezas: number;
  cada: number;
  unit: string;
  measure: Measure;
  fueraDeFefo: boolean;
}) {
  const [observacion, setObservacion] = useState("");
  const [cantidadTexto, setCantidadTexto] = useState("");
  const [state, action, pending] = useActionState<TrayState, FormData>(dispatchStock, null);
  const descarte = destino === "descarte";
  const cantidad = leerCantidad(cantidadTexto);
  const valida = Number.isFinite(cantidad) && cantidad > 0 && cada > 0 && cantidad <= maxCantidad + 0.0005;
  const completa = valida && Math.abs(cantidad - maxCantidad) <= 0.0005;
  const piezas = valida ? (completa ? maxPiezas : cantidad / cada) : 0;
  if (state && "saved" in state) {
    return (
      <p className="text-sm text-[#143d2c]">
        {state.message}{" "}
        <Link href="/bandeja" prefetch={false} className="font-semibold text-copper hover:underline">
          Abrir bandeja
        </Link>
      </p>
    );
  }
  if (maxPiezas <= 0) return null;
  return (
    <form action={action} className="grid gap-2">
      {aviso}
      <input type="hidden" name="destino" value={destino} />
      <input type="hidden" name="medida" value={measure} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="stockId" value={stockId} />
      <label className="text-sm font-medium">
        {etiquetaSalida(measure, descarte)}
        <input
          className="field mt-1 w-36"
          name="cantidad"
          type="number"
          min={0}
          max={maxCantidad}
          step="any"
          required
          value={cantidadTexto}
          onChange={(event) => setCantidadTexto(event.target.value)}
          aria-label={`${etiquetaSalida(measure, descarte)} de ${lotId}`}
          placeholder="Cant."
        />
      </label>
      <p className="text-xs text-stone-600">
        Saldo {formatQty(maxCantidad, measure)} · {formatPiezas(maxPiezas)} {nombrePieza(maxPiezas, unit)}
        {cada > 0 ? ` · ${formatQty(cada, measure)} por ${unit}` : ""}
      </p>
      {valida ? (
        <p className="text-sm">
          Equivale a {formatPiezas(piezas)} {nombrePieza(piezas, unit)}.
          {completa
            ? comparteCasillero
              ? " Si Calidad aprueba, sale todo este saldo y el casillero sigue ocupado por otro material."
              : " Si Calidad aprueba, el casillero queda libre."
            : ` Si Calidad aprueba, la paleta conserva ${formatPiezas(Math.max(0, maxPiezas - piezas))} ${nombrePieza(Math.max(0, maxPiezas - piezas), unit)}.`}
        </p>
      ) : null}
      {fueraDeFefo ? (
        <label className="text-sm font-medium">
          Observación
          <textarea
            className="field min-h-20"
            name="observacion"
            required
            value={observacion}
            onChange={(event) => setObservacion(event.target.value)}
            maxLength={240}
            placeholder="Por qué se saca esta paleta y no la que FEFO recomienda"
            aria-label={`Observación de ${lotId}`}
          />
        </label>
      ) : null}
      <p className="text-xs text-stone-600">Queda en la bandeja hasta que Calidad la apruebe.</p>
      {state && "error" in state ? (
        <p role="alert" className="text-sm text-blocked">
          {state.error}
        </p>
      ) : null}
      <button className="btn w-fit" type="submit" disabled={pending || (fueraDeFefo && observacion.trim() === "")}>
        {pending ? "Enviando…" : "Enviar a la bandeja"}
      </button>
    </form>
  );
}

function leerCantidad(texto: string) {
  const parsed = Number(texto.trim().replace(",", "."));
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}
