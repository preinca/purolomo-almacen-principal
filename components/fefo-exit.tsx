"use client";

import { useState } from "react";
import { dispatchStock } from "@/app/actions";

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
  if (!open) {
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Dar Salida
      </button>
    );
  }
  return (
    <form action={dispatchStock} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="destino" value={destino} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="stockId" value={stockId} />
      <label className="text-sm font-medium">
        Paquetes a retirar
        <input className="field mt-1 w-28" name="units" type="number" min={1} max={max} step={1} required autoFocus aria-label={`Paquetes de ${lotId}`} placeholder="Cant." />
      </label>
      <p className="w-full text-xs text-stone-600">Queda en la bandeja hasta que Calidad la apruebe.</p>
      <button className="btn" type="submit">
        Enviar a la bandeja
      </button>
      <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>
        Cancelar
      </button>
    </form>
  );
}
