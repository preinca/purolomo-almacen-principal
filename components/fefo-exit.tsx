"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { dispatchStock, type TrayState } from "@/app/actions";

export function FefoExit({
  destino,
  productId,
  stockId,
  lotId,
  max,
  fueraDeFefo,
}: {
  destino: string;
  productId: string;
  stockId: string;
  lotId: string;
  max: number;
  fueraDeFefo: boolean;
}) {
  const [observacion, setObservacion] = useState("");
  const [state, action, pending] = useActionState<TrayState, FormData>(dispatchStock, null);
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
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="destino" value={destino} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="stockId" value={stockId} />
      <label className="text-sm font-medium">
        Paquetes a retirar
        <input className="field mt-1 w-28" name="units" type="number" min={1} max={max} step={1} required aria-label={`Paquetes de ${lotId}`} placeholder="Cant." />
      </label>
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
