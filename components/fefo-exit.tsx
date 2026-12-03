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
}: {
  destino: string;
  productId: string;
  stockId: string;
  lotId: string;
  max: number;
}) {
  const [open, setOpen] = useState(false);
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
  if (!open) {
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Dar Salida
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="destino" value={destino} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="stockId" value={stockId} />
      <label className="text-sm font-medium">
        Paquetes a retirar
        <input className="field mt-1 w-28" name="units" type="number" min={1} max={max} step={1} required autoFocus aria-label={`Paquetes de ${lotId}`} placeholder="Cant." />
      </label>
      <p className="w-full text-xs text-stone-600">Queda en la bandeja hasta que Calidad la apruebe.</p>
      {state && "error" in state ? (
        <p role="alert" className="w-full text-sm text-blocked">
          {state.error}
        </p>
      ) : null}
      <button className="btn" type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Enviar a la bandeja"}
      </button>
      <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>
        Cancelar
      </button>
    </form>
  );
}
