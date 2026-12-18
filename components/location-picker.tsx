"use client";

import { useEffect, useMemo, useState } from "react";
import { cifrasPaleta, formatInt } from "@/lib/format";
import type { Level } from "@/lib/types";
import { DEPTH_COUNT, LEVELS, PASILLO_COUNT, RACK_COUNT, avisoUbicacionParcial, cabeEnParcial, esPasillo, fillRack, fillReception, locationId, pasilloId } from "@/lib/warehouse";

const LEVEL_NAME: Record<Level, string> = {
  A: "Nivel A · piso",
  B: "Nivel B",
  C: "Nivel C",
  D: "Nivel D · arriba",
};

export function LocationPicker({
  open,
  palletTotal,
  unavailable,
  value,
  onChange,
  onClose,
  onFill,
  onListo,
  busy = false,
  notice,
  alerta,
  single = false,
  occupied,
  sinPasillo = false,
  listoLabel = "Listo",
  numeroDe,
  parcialDesde = null,
}: {
  open: boolean;
  palletTotal: number;
  unavailable: string[];
  value: string[];
  onChange: (locations: string[]) => void;
  onClose: () => void;
  onFill?: (locations: string[], modo: "auto" | "aqui") => void;
  onListo?: (locations: string[]) => void;
  busy?: boolean;
  notice?: string | null;
  alerta?: string | null;
  single?: boolean;
  occupied?: string[];
  sinPasillo?: boolean;
  listoLabel?: string;
  numeroDe?: (index: number) => number;
  parcialDesde?: number | null;
}) {
  const [rack, setRack] = useState<number | null>(null);
  const [pasillos, setPasillos] = useState(false);
  const [rechazo, setRechazo] = useState<string | null>(null);
  const taken = useMemo(() => new Set(unavailable), [unavailable]);
  const ocupados = useMemo(() => new Set(occupied ?? []), [occupied]);
  const intercambia = occupied != null;
  const chosen = useMemo(() => new Set(value), [value]);
  const racks = useMemo(() => {
    return Array.from({ length: RACK_COUNT }, (_, index) => {
      const number = index + 1;
      let free = 0;
      let picked = 0;
      let busy = 0;
      for (const level of LEVELS) {
        for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) {
          const id = locationId(number, level, depth);
          if (chosen.has(id)) picked += 1;
          else if (taken.has(id)) continue;
          else if (ocupados.has(id)) busy += 1;
          else free += 1;
        }
      }
      return { number, free, picked, busy };
    });
  }, [taken, chosen, ocupados]);
  const slots = useMemo(() => {
    if (rack == null) return [];
    const rows: { id: string; level: Level; depth: number; occupied: boolean }[] = [];
    for (const level of LEVELS) {
      for (let depth = 1; depth <= DEPTH_COUNT; depth += 1) {
        const id = locationId(rack, level, depth);
        if (taken.has(id)) continue;
        rows.push({ id, level, depth, occupied: ocupados.has(id) });
      }
    }
    return rows;
  }, [rack, taken, ocupados]);
  const pending = Math.max(0, palletTotal - value.length);
  const freeLeft = racks.reduce((sum, item) => sum + item.free, 0);
  const siguienteEsParcial = parcialDesde != null && value.length >= parcialDesde && pending > 0;

  useEffect(() => {
    if (open) {
      setRack(null);
      setPasillos(false);
      setRechazo(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  function aplicar(ids: string[]) {
    if (parcialDesde == null) {
      setRechazo(null);
      onChange(ids);
      return;
    }
    const limpias: string[] = [];
    let aviso: string | null = null;
    for (const id of ids) {
      if (limpias.length >= parcialDesde && !cabeEnParcial(id)) {
        aviso = avisoUbicacionParcial(id);
        continue;
      }
      limpias.push(id);
    }
    setRechazo(aviso);
    onChange(limpias);
  }

  function toggle(id: string) {
    const base = value.length > 0 && value.every((item) => esPasillo(item)) ? [] : value;
    if (base.includes(id)) {
      aplicar(base.filter((item) => item !== id));
      return;
    }
    if (base.length >= palletTotal) return;
    aplicar([...base, id]);
  }

  function elegirPasillo(numero: number) {
    if (palletTotal <= 0) return;
    onChange(Array.from({ length: palletTotal }, () => pasilloId(numero)));
    onClose();
  }

  const rackActual = rack == null ? null : (racks.find((item) => item.number === rack) ?? null);
  const rackFree = rackActual?.free ?? 0;
  const rackOcupados = rackActual?.busy ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071422]/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="elegir-ubicacion-titulo"
        className="grid h-[min(85vh,720px)] w-full max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="elegir-ubicacion-titulo" className="text-lg font-semibold">
              {pasillos ? "Elige el pasillo" : rack == null ? (single ? "Elige el rack de destino" : "Elige el rack") : `Rack ${String(rack).padStart(2, "0")}`}
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              {single
                ? value.length === 1
                  ? `Casillero elegido: ${value[0]}.`
                  : intercambia
                    ? "Elige un casillero libre, o uno ocupado para intercambiar las paletas."
                    : "Elige un casillero libre. El actual no aparece porque está ocupado."
                : `Paletas ubicadas ${formatInt(value.length)} de ${formatInt(palletTotal)}.${pending > 0 ? ` Faltan ${formatInt(pending)}.` : " Ya están todas."}`}
            </p>
          </div>
          <button className="btn-quiet" type="button" onClick={onClose}>
            Cerrar
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          {notice ? (
            <p role="status" className="mb-4 rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm leading-6 text-[#143d2c]">
              {notice}
            </p>
          ) : null}
          {parcialDesde != null ? (
            <p className="mb-4 text-sm leading-6 text-stone-700">Las paletas del arreglo parcial solo se guardan en los niveles A y B, o en el pasillo.</p>
          ) : null}
          {alerta ? (
            <p role="status" className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950">
              {alerta}
            </p>
          ) : null}
          {rechazo ? (
            <p role="status" className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-950">
              {rechazo}
            </p>
          ) : null}
          {pasillos ? (
            <div className="grid gap-3">
              <p className="text-sm text-stone-700">Elige un pasillo. Todas las paletas de esta recepción quedan ahí hasta que se acomoden en un rack.</p>
              <button
                type="button"
                className="rounded-lg border border-line px-3 py-4 text-center hover:border-copper"
                onClick={() => elegirPasillo(9)}
              >
                <span className="block text-lg font-semibold">Pasillo 9</span>
              </button>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {Array.from({ length: PASILLO_COUNT - 1 }, (_, index) => PASILLO_COUNT - 1 - index).map((numero) => (
                  <button
                    key={numero}
                    type="button"
                    className="rounded-lg border border-line px-2 py-4 text-center hover:border-copper"
                    onClick={() => elegirPasillo(numero)}
                  >
                    <span className="block font-mono text-lg font-semibold">{numero}</span>
                    <span className="mt-1 block text-xs text-stone-600">Pasillo</span>
                  </button>
                ))}
              </div>
              <p className="text-sm leading-6 text-stone-700">Las ubicaciones en Pasillo son temporales, recuerde reacomodarlas en un casillero.</p>
            </div>
          ) : rack == null ? (
            <div className="grid gap-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {racks.map((item) => {
                  const disabled = item.free === 0 && item.picked === 0 && item.busy === 0;
                  return (
                    <button
                      key={item.number}
                      type="button"
                      className="rounded-lg border border-line px-3 py-3 text-left hover:border-copper disabled:cursor-not-allowed disabled:opacity-40"
                      disabled={disabled}
                      onClick={() => setRack(item.number)}
                    >
                      <span className="block font-mono text-lg font-semibold">{String(item.number).padStart(2, "0")}</span>
                      <span className="mt-1 block text-xs text-stone-600">
                        {item.free === 0 ? (item.busy > 0 ? `${formatInt(item.busy)} ocupados` : "Sin casilleros libres") : `${formatInt(item.free)} libres`}
                        {item.free > 0 && item.busy > 0 ? ` · ${formatInt(item.busy)} ocupados` : ""}
                        {item.picked > 0 ? ` · ${formatInt(item.picked)} elegidas` : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
              {single || sinPasillo ? null : (
                <button
                  type="button"
                  className="rounded-lg border border-line px-3 py-3 text-left hover:border-copper"
                  onClick={() => setPasillos(true)}
                >
                  <span className="block text-lg font-semibold">Pasillo</span>
                  <span className="mt-1 block text-xs text-stone-600">Ubicación temporal para toda la recepción</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid gap-4">
              <p className="text-sm text-stone-700">
                {intercambia
                  ? "Los casilleros van del piso hacia arriba, y en cada nivel de la profundidad 01 a la 42. Los ocupados se pueden elegir para intercambiar las paletas."
                  : "Los casilleros libres van del piso hacia arriba, y en cada nivel de la profundidad 01 a la 42."}
              </p>
              {siguienteEsParcial && slots.every((slot) => slot.level !== "A" && slot.level !== "B") ? (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  En este rack no quedan casilleros en A o B para la paleta del arreglo parcial. Elige otro rack o el pasillo.
                </p>
              ) : null}
              {pending > 0 && rackFree === 0 && rackOcupados === 0 ? (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  {single
                    ? "Este rack no tiene casilleros libres. Vuelve atrás y elige otro."
                    : freeLeft === 0
                      ? sinPasillo
                        ? "Este rack ya no tiene casilleros libres y el resto del almacén tampoco."
                        : "Este rack ya no tiene casilleros libres y el resto del almacén tampoco. Vuelve atrás y elige Pasillo."
                      : `Este rack ya no tiene casilleros libres. Vuelve atrás y elige otro rack para las ${formatInt(pending)} paletas que faltan.`}
                </p>
              ) : null}
              {LEVELS.map((level) => {
                const levelSlots = slots.filter((slot) => slot.level === level);
                if (levelSlots.length === 0) return null;
                return (
                  <section key={level}>
                    <h3 className="text-sm font-semibold">{LEVEL_NAME[level]}</h3>
                    <div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(4.6rem,1fr))] gap-1.5">
                      {levelSlots.map((slot) => {
                        const index = value.indexOf(slot.id);
                        const selected = index >= 0;
                        const cerrado = !selected && siguienteEsParcial && (slot.level === "C" || slot.level === "D");
                        const tono = selected
                          ? "rounded-md bg-copper px-2 py-2 text-xs font-semibold text-white"
                          : cerrado
                            ? "cursor-not-allowed rounded-md bg-[#e7eef4] px-2 py-2 text-xs font-semibold text-stone-400"
                            : slot.occupied
                              ? "rounded-md border border-amber-700 bg-amber-50 px-2 py-2 text-xs font-semibold text-ink hover:bg-amber-100"
                              : "rounded-md bg-[#e7eef4] px-2 py-2 text-xs font-semibold text-ink hover:bg-[#d5e3ef]";
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            aria-pressed={selected}
                            disabled={cerrado}
                            className={tono}
                            onClick={() => toggle(slot.id)}
                          >
                            <span className="block font-mono">{slot.level}{String(slot.depth).padStart(2, "0")}</span>
                            {selected ? <span className="block">Paleta {cifrasPaleta((numeroDe ?? ((posicion) => posicion + 1))(index))}</span> : slot.occupied ? <span className="block">Ocupado</span> : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {pasillos ? (
              <button
                className="btn-quiet"
                type="button"
                onClick={() => setPasillos(false)}
              >
                Volver a los racks
              </button>
            ) : rack == null ? (
              <span className="text-sm text-stone-600">Selecciona un rack para ver sus casilleros.</span>
            ) : (
              <button className="btn-quiet" type="button" onClick={() => setRack(null)}>
                Volver a los racks
              </button>
            )}
            {!single && !pasillos ? (
              <button
                className="btn"
                type="button"
                disabled={busy || palletTotal === 0 || (rack == null ? freeLeft === 0 : rackFree === 0)}
                onClick={() => {
                  if (rack == null) onFill?.(fillReception(palletTotal, unavailable, parcialDesde ?? palletTotal), "auto");
                  else onFill?.(fillRack(rack, palletTotal, unavailable, parcialDesde ?? palletTotal), "aqui");
                }}
              >
                {rack == null ? "Ordenar automáticamente" : "Ordenar aquí"}
              </button>
            ) : null}
          </div>
          <button className="btn" type="button" onClick={() => (onListo ? onListo(value) : onClose())} disabled={busy || (pending > 0 && freeLeft > 0)}>
            {listoLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
