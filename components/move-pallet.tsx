"use client";

import { useState } from "react";
import { movePallet } from "@/app/actions";
import { LocationPicker } from "@/components/location-picker";
import { formatLocation } from "@/lib/format";

export function MovePallet({
  stockId,
  lotId,
  unavailable,
  occupied,
  label = "Cambiar casillero",
  share = false,
  hosts = [],
  current = "",
}: {
  stockId: string;
  lotId: string;
  unavailable: string[];
  occupied?: string[];
  label?: string;
  share?: boolean;
  hosts?: string[];
  current?: string;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [observacion, setObservacion] = useState("");
  const [acepta, setAcepta] = useState(false);
  const target = chosen[0] ?? "";
  const ajenos = (occupied ?? []).filter((id) => id !== current);
  const intercambio = ajenos.includes(target);
  function elegir(ids: string[]) {
    setChosen(ids);
    setAcepta(false);
  }
  const lista = (
    <label className="text-sm font-medium">
      Observación
      <textarea
        className="field min-h-20"
        name="observacion"
        required
        value={observacion}
        onChange={(event) => setObservacion(event.target.value)}
        maxLength={240}
        placeholder="Por qué se cambia esta paleta de casillero"
        aria-label={`Observación del cambio de ${lotId}`}
      />
    </label>
  );
  if (share) {
    const options = hosts.filter((id) => id !== current);
    return (
      <form action={movePallet} className="mt-3 grid gap-2">
        <input type="hidden" name="stockId" value={stockId} />
        <input type="hidden" name="lotId" value={lotId} />
        <label className="text-sm font-medium">
          Paleta de apoyo
          <select className="field" name="locationId" required defaultValue="">
            <option value="" disabled>
              Elige un casillero ocupado
            </option>
            {options.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        {lista}
        <button className="btn" type="submit" disabled={options.length === 0 || observacion.trim() === ""}>
          {label}
        </button>
      </form>
    );
  }

  return (
    <div className="mt-3">
      {target && intercambio && !acepta ? (
        <div className="grid gap-2">
          <p className="text-sm">Este casillero está ocupado. ¿Desea intercambiar la posición entre las paletas?</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn" type="button" onClick={() => setAcepta(true)}>
              Sí
            </button>
            <button
              className="btn-quiet"
              type="button"
              onClick={() => {
                setChosen([]);
                setAcepta(false);
              }}
            >
              No
            </button>
          </div>
        </div>
      ) : target ? (
        <form action={movePallet} className="grid gap-2">
          <input type="hidden" name="stockId" value={stockId} />
          <input type="hidden" name="lotId" value={lotId} />
          <input type="hidden" name="locationId" value={target} />
          {intercambio ? <input type="hidden" name="intercambio" value="1" /> : null}
          <p className="text-sm">
            {intercambio ? (
              <>
                Las paletas intercambian de posición. Esta pasa a <span className="font-mono font-semibold">{target}</span> y la que está ahí pasa a este casillero.
              </>
            ) : (
              <>
                La paleta pasará a <span className="font-mono font-semibold">{target}</span>, {formatLocation(target)}. El casillero actual queda libre.
              </>
            )}
          </p>
          {lista}
          <div className="flex flex-wrap gap-2">
            <button className="btn" type="submit" disabled={observacion.trim() === ""}>
              {intercambio ? "Confirmar intercambio" : "Confirmar cambio"}
            </button>
            <button
              className="btn-quiet"
              type="button"
              onClick={() => {
                setChosen([]);
                setAcepta(false);
              }}
            >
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
        unavailable={[...unavailable, current].filter((id) => id !== "")}
        occupied={occupied == null ? undefined : ajenos}
        value={chosen}
        onChange={elegir}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
