"use client";

import { useState } from "react";
import { movePallet } from "@/app/actions";
import { LocationPicker } from "@/components/location-picker";
import { formatLocation } from "@/lib/format";

export function MovePallet({
  stockId,
  lotId,
  unavailable,
  label = "Cambiar casillero",
}: {
  stockId: string;
  lotId: string;
  unavailable: string[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const target = chosen[0] ?? "";

  return (
    <div className="mt-3">
      {target ? (
        <form action={movePallet} className="grid gap-2">
          <input type="hidden" name="stockId" value={stockId} />
          <input type="hidden" name="lotId" value={lotId} />
          <input type="hidden" name="locationId" value={target} />
          <p className="text-sm">
            La paleta pasará a <span className="font-mono font-semibold">{target}</span>, {formatLocation(target)}. El casillero actual queda libre.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" type="submit">
              Confirmar cambio
            </button>
            <button className="btn-quiet" type="button" onClick={() => setChosen([])}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button className="btn-quiet" type="button" onClick={() => setOpen(true)}>
          {label}
        </button>
      )}
      <LocationPicker
        open={open}
        single
        palletTotal={1}
        unavailable={unavailable}
        value={chosen}
        onChange={setChosen}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
