"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Material = { id: string; code: string; name: string };

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function etiqueta(material: Material) {
  return `${material.code} · ${material.name}`;
}

export function DispatchPicker({
  products,
  selected,
  destino,
}: {
  products: Material[];
  selected: string;
  destino: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [pending, startTransition] = useTransition();
  const actual = products.find((item) => item.id === selected);
  const [texto, setTexto] = useState(actual ? etiqueta(actual) : "");
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    setTexto(actual ? etiqueta(actual) : "");
  }, [actual]);

  const consulta = fold(texto.trim());
  const visibles = consulta ? products.filter((item) => fold(`${item.code} ${item.name}`).includes(consulta)).slice(0, 12) : [];

  function ir(productId: string) {
    const params = new URLSearchParams({ destino });
    if (productId) params.set("producto", productId);
    startTransition(() => router.push(`/salidas?${params.toString()}`));
  }

  function elegir(item: Material) {
    setTexto(etiqueta(item));
    setAbierto(false);
    if (item.id !== selected) ir(item.id);
  }

  return (
    <div className="panel">
      <div className="relative text-sm">
        <label className="block font-semibold" htmlFor={listId}>
          Busca la materia prima o el material que vas a despachar
        </label>
        <input
          id={listId}
          className="field"
          role="combobox"
          aria-expanded={abierto && consulta !== ""}
          aria-controls={`${listId}-lista`}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Escribe el código o el nombre"
          value={texto}
          onChange={(event) => {
            const next = event.target.value;
            setTexto(next);
            setAbierto(true);
            if (next.trim() === "" && selected) ir("");
          }}
          onFocus={(event) => {
            setAbierto(true);
            event.currentTarget.select();
          }}
          onBlur={() => {
            setAbierto(false);
            if (texto.trim() === "") return;
            const exacto = products.find((item) => fold(etiqueta(item)) === fold(texto.trim()));
            if (exacto) elegir(exacto);
            else if (actual) setTexto(etiqueta(actual));
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setAbierto(false);
            if (event.key === "Enter") {
              event.preventDefault();
              if (visibles[0]) elegir(visibles[0]);
            }
          }}
        />
        {abierto && consulta ? (
          <ul id={`${listId}-lista`} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-card shadow-sm">
            {visibles.length === 0 ? (
              <li className="px-3 py-2 text-sm text-stone-600">Ningún material con saldo coincide.</li>
            ) : (
              visibles.map((item) => (
                <li key={item.id} role="option" aria-selected={item.id === selected}>
                  <button
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-paper"
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => elegir(item)}
                  >
                    {etiqueta(item)}
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-stone-600">
        {pending ? "Buscando…" : selected ? "Borra la búsqueda para ver todo en orden FEFO." : "Sin búsqueda se muestra todo en orden FEFO, de lo más próximo a vencer hacia adelante."}
      </p>
    </div>
  );
}
