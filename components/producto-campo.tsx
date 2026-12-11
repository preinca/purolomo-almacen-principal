"use client";

import { useEffect, useId, useState } from "react";
import type { Product } from "@/lib/types";

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function etiqueta(product: Product) {
  return `${product.code} · ${product.name}`;
}

export function ProductoCampo({
  products,
  value,
  onChange,
}: {
  products: Product[];
  value: string;
  onChange: (id: string) => void;
}) {
  const listId = useId();
  const selected = products.find((item) => item.id === value);
  const [texto, setTexto] = useState(selected ? etiqueta(selected) : "");
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (selected) setTexto(etiqueta(selected));
  }, [selected]);

  const consulta = fold(texto.trim());
  const visibles = consulta
    ? products.filter((item) => fold(`${item.code} ${item.name}`).includes(consulta)).slice(0, 12)
    : [];

  function elegir(item: Product) {
    onChange(item.id);
    setTexto(etiqueta(item));
    setAbierto(false);
  }

  return (
    <div className="relative text-sm font-medium">
      <label htmlFor={listId}>Producto</label>
      <input
        id={listId}
        className="field"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={`${listId}-lista`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Busca por código o nombre"
        value={texto}
        required
        onChange={(event) => {
          const next = event.target.value;
          setTexto(next);
          setAbierto(true);
          const exacto = products.find((item) => fold(etiqueta(item)) === fold(next.trim()));
          if (exacto) onChange(exacto.id);
          else if (value) onChange("");
        }}
        onFocus={(event) => {
          setAbierto(true);
          event.currentTarget.select();
        }}
        onBlur={() => {
          setAbierto(false);
          const exacto = products.find((item) => fold(etiqueta(item)) === fold(texto.trim()));
          if (exacto) elegir(exacto);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setAbierto(false);
        }}
      />
      <input type="hidden" name="productId" value={value} />
      {abierto && consulta ? (
        <ul id={`${listId}-lista`} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-card shadow-sm">
          {visibles.length === 0 ? (
            <li className="px-3 py-2 text-sm font-normal text-stone-600">Ningún producto coincide.</li>
          ) : (
            visibles.map((item) => (
              <li key={item.id} role="option" aria-selected={item.id === value}>
                <button
                  className="block w-full px-3 py-2 text-left text-sm font-normal hover:bg-paper"
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => elegir(item)}
                >
                  {etiqueta(item)}
                  {item.packaging ? " · Empaque" : ""}
                  {item.allergen ? " · Alérgeno" : ""}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}