"use client";

import { useEffect, useId, useState } from "react";

type Supplier = { id: string; name: string };

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

export function ProveedorCampo({
  suppliers,
  value,
  onChange,
}: {
  suppliers: Supplier[];
  value: string;
  onChange: (id: string) => void;
}) {
  const listId = useId();
  const selected = suppliers.find((item) => item.id === value);
  const [texto, setTexto] = useState(selected?.name ?? "");
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    setTexto(selected?.name ?? "");
  }, [selected?.name]);

  if (suppliers.length === 0) {
    return (
      <div className="text-sm">
        <p className="font-medium">Proveedor</p>
        <p className="mt-2 rounded-md border border-line bg-paper px-3 py-2 leading-6">
          No hay proveedores. El administrador los agrega en Catálogo.
        </p>
        <input type="hidden" name="supplierId" value="" />
      </div>
    );
  }

  const consulta = fold(texto.trim());
  const visibles = consulta ? suppliers.filter((item) => fold(item.name).includes(consulta)).slice(0, 12) : [];

  function elegir(item: Supplier) {
    onChange(item.id);
    setTexto(item.name);
    setAbierto(false);
  }

  return (
    <div className="relative text-sm font-medium">
      <label htmlFor={listId}>Proveedor</label>
      <input
        id={listId}
        className="field"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={`${listId}-lista`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Busca el nombre del proveedor"
        value={texto}
        onChange={(event) => {
          const next = event.target.value;
          setTexto(next);
          setAbierto(true);
          if (value) onChange("");
        }}
        onFocus={() => setAbierto(true)}
        onBlur={() => setAbierto(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setAbierto(false);
        }}
      />
      <input type="hidden" name="supplierId" value={value} />
      {abierto && consulta ? (
        <ul id={`${listId}-lista`} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-md border border-line bg-card shadow-sm">
          {visibles.length === 0 ? (
            <li className="px-3 py-2 text-sm font-normal text-stone-600">Ningún proveedor coincide.</li>
          ) : (
            visibles.map((item) => (
              <li key={item.id} role="option" aria-selected={item.id === value}>
                <button
                  className="block w-full px-3 py-2 text-left text-sm font-normal hover:bg-paper"
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => elegir(item)}
                >
                  {item.name}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
