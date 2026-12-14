"use client";

import { useState } from "react";
import { crearProveedor, eliminarProducto, eliminarProveedor, guardarProveedor } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { Confirmar } from "@/components/confirmar";
import { ProductForm } from "@/components/product-form";
import { etiquetaMedida } from "@/lib/format";
import type { Product, Supplier } from "@/lib/types";

const POR_PAGINA = 20;

export function Catalogo({
  admin,
  products,
  suppliers,
}: {
  admin: boolean;
  products: Product[];
  suppliers: Supplier[];
}) {
  const [abierto, setAbierto] = useState<"producto" | "proveedor" | null>(null);
  const [paginaProductos, setPaginaProductos] = useState(1);
  const [paginaProveedores, setPaginaProveedores] = useState(1);
  const productos = paginaDe(products, paginaProductos);
  const proveedores = paginaDe(suppliers, paginaProveedores);

  return (
    <div className="grid gap-6">
      {admin ? (
        <div className="flex w-max max-w-full flex-col items-stretch gap-2">
          <button
            type="button"
            className="btn"
            aria-expanded={abierto === "producto"}
            aria-controls="formulario-producto"
            onClick={() => setAbierto((actual) => (actual === "producto" ? null : "producto"))}
          >
            Añadir Materia Prima/Material de empaque
          </button>
          <button
            type="button"
            className="btn"
            aria-expanded={abierto === "proveedor"}
            aria-controls="formulario-proveedor"
            onClick={() => setAbierto((actual) => (actual === "proveedor" ? null : "proveedor"))}
          >
            Añadir Proveedor
          </button>
        </div>
      ) : null}

      {admin && abierto === "producto" ? (
        <div id="formulario-producto">
          <ProductForm />
        </div>
      ) : null}
      {admin && abierto === "proveedor" ? (
        <form id="formulario-proveedor" action={crearProveedor} className="panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="text-sm font-medium">
            Nombre del proveedor
            <input className="field" name="name" required maxLength={120} placeholder="Nombre de la empresa" />
          </label>
          <button className="btn" type="submit">
            Agregar proveedor
          </button>
        </form>
      ) : null}

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-semibold">Materias primas y material de empaque</h2>
          {products.length > POR_PAGINA ? (
            <p className="mt-1 text-sm text-stone-600">
              {productos.desde + 1}–{productos.hasta} de {products.length}
            </p>
          ) : null}
        </div>
        {products.length === 0 ? (
          <p className="text-sm text-stone-700">Todavía no hay productos en el catálogo.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-card">
            <table className="sheet">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  <th>Medida</th>
                  <th>Tipo</th>
                  <th>Alérgeno</th>
                  {admin ? <th>Acción</th> : null}
                </tr>
              </thead>
              <tbody>
                {productos.visibles.map((product) => (
                  <tr key={product.id}>
                    <td className="font-mono">{product.code}</td>
                    <td>{product.name}</td>
                    <td>
                      {etiquetaMedida(product.measure ?? "kg")}
                      <span className="mt-1 block text-xs text-stone-500">{product.unit}</span>
                    </td>
                    <td>{product.packaging ? "Empaque" : "Materia prima"}</td>
                    <td>{product.allergen ? <AllergenMark /> : <span className="text-sm text-stone-500">No</span>}</td>
                    {admin ? (
                      <td>
                        <Confirmar
                          action={eliminarProducto}
                          fields={{ productId: product.id }}
                          pregunta={`¿Está seguro de eliminar ${product.name}?`}
                        >
                          Eliminar
                        </Confirmar>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion etiqueta="Páginas de materias primas y material de empaque" pagina={productos.actual} paginas={productos.paginas} onChange={setPaginaProductos} />
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-semibold">Proveedores</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-700">
            La recepción elige el proveedor de esta lista. Si se elimina uno, las entradas ya registradas conservan el nombre.
          </p>
          {suppliers.length > POR_PAGINA ? (
            <p className="mt-1 text-sm text-stone-600">
              {proveedores.desde + 1}–{proveedores.hasta} de {suppliers.length}
            </p>
          ) : null}
        </div>
        {suppliers.length === 0 ? (
          <p className="text-sm text-stone-700">Todavía no hay proveedores.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-line bg-card">
            <table className="sheet">
              <thead>
                <tr>
                  <th>Nombre</th>
                  {admin ? <th className="w-40">Acción</th> : null}
                </tr>
              </thead>
              <tbody>
                {proveedores.visibles.map((supplier) => (
                  <tr key={supplier.id}>
                    <td>
                      {admin ? (
                        <form action={guardarProveedor} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="supplierId" value={supplier.id} />
                          <input className="field min-w-0 max-w-md" name="name" required maxLength={120} defaultValue={supplier.name} />
                          <button className="text-sm font-semibold text-copper hover:underline" type="submit">
                            Guardar
                          </button>
                        </form>
                      ) : (
                        supplier.name
                      )}
                    </td>
                    {admin ? (
                      <td>
                        <Confirmar
                          action={eliminarProveedor}
                          fields={{ supplierId: supplier.id }}
                          pregunta={`¿Está seguro de eliminar al proveedor ${supplier.name}?`}
                        >
                          Eliminar
                        </Confirmar>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion etiqueta="Páginas de proveedores" pagina={proveedores.actual} paginas={proveedores.paginas} onChange={setPaginaProveedores} />
      </section>
    </div>
  );
}

function paginaDe<T>(lista: T[], pagina: number) {
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const actual = Math.min(Math.max(1, pagina), paginas);
  const desde = (actual - 1) * POR_PAGINA;
  const visibles = lista.slice(desde, desde + POR_PAGINA);
  return { paginas, actual, desde, hasta: desde + visibles.length, visibles };
}

function Paginacion({
  etiqueta,
  pagina,
  paginas,
  onChange,
}: {
  etiqueta: string;
  pagina: number;
  paginas: number;
  onChange: (pagina: number) => void;
}) {
  if (paginas <= 1) return null;
  return (
    <nav aria-label={etiqueta} className="flex flex-wrap gap-1">
      {Array.from({ length: paginas }, (_, index) => index + 1).map((numero) => (
        <button
          key={numero}
          type="button"
          aria-current={numero === pagina ? "page" : undefined}
          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-semibold ${numero === pagina ? "bg-copper text-white" : "border border-line bg-white text-ink hover:bg-[#f4f4f4]"}`}
          onClick={() => onChange(numero)}
        >
          {numero}
        </button>
      ))}
    </nav>
  );
}
