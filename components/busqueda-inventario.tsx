"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import type { OpcionInventario } from "@/lib/store";

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

export function BusquedaInventario({ query, opciones }: { query: string; opciones: OpcionInventario[] }) {
  const router = useRouter();
  const listId = useId();
  const elegida = opciones.find((item) => fold(item.consulta) === fold(query.trim()));
  const [texto, setTexto] = useState(elegida?.tipo === "producto" ? elegida.titulo : query);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    const actual = opciones.find((item) => fold(item.consulta) === fold(query.trim()));
    setTexto(actual?.tipo === "producto" ? actual.titulo : query);
  }, [opciones, query]);

  const consulta = fold(texto.trim());
  const visibles = consulta
    ? opciones.filter((item) => fold(`${item.titulo} ${item.detalle} ${item.consulta}`).includes(consulta)).slice(0, 12)
    : [];

  function elegir(item: OpcionInventario) {
    setTexto(item.titulo);
    setAbierto(false);
    router.push(`/inventario?q=${encodeURIComponent(item.consulta)}`);
  }

  return (
    <div className="relative w-full max-w-md text-sm font-medium">
      <label htmlFor={listId}>Buscar</label>
      <input
        id={listId}
        className="field text-base sm:text-sm"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={`${listId}-lista`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Lote, código o nombre"
        value={texto}
        onChange={(event) => {
          const next = event.target.value;
          setTexto(next);
          setAbierto(true);
          if (!next.trim() && query) router.push("/inventario");
        }}
        onFocus={(event) => {
          setAbierto(true);
          event.currentTarget.select();
        }}
        onBlur={() => {
          setAbierto(false);
          const exacto = opciones.find((item) => fold(item.titulo) === consulta || fold(item.consulta) === consulta);
          if (exacto && fold(exacto.consulta) !== fold(query.trim())) elegir(exacto);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setAbierto(false);
          if (event.key === "Enter" && visibles[0]) {
            event.preventDefault();
            elegir(visibles[0]);
          }
        }}
      />
      {abierto && consulta ? (
        <ul id={`${listId}-lista`} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-card shadow-sm">
          {visibles.length === 0 ? (
            <li className="px-3 py-2 text-sm font-normal text-stone-600">Nada coincide en el inventario.</li>
          ) : (
            visibles.map((item) => (
              <li key={`${item.tipo}-${item.consulta}`} role="option" aria-selected={fold(item.consulta) === fold(query.trim())}>
                <button
                  className="block w-full px-3 py-2 text-left text-sm font-normal hover:bg-paper"
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => elegir(item)}
                >
                  <span className="block">{item.titulo}</span>
                  <span className="block text-xs text-stone-600">{item.tipo === "lote" ? `Lote · ${item.detalle}` : item.detalle}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
