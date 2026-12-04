import { crearProveedor, eliminarProducto, eliminarProveedor, guardarProveedor } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { Banner } from "@/components/banner";
import { Confirmar } from "@/components/confirmar";
import { PageHeader } from "@/components/page-header";
import { ProductForm } from "@/components/product-form";
import { StoreError, getProductCatalog, listSuppliers } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sesion = await exigirSesion();
  const params = await searchParams;
  const admin = sesion.rango === "administrador";
  let products: Awaited<ReturnType<typeof getProductCatalog>> = [];
  let suppliers: Awaited<ReturnType<typeof listSuppliers>> = [];
  let aviso = "";
  try {
    products = await getProductCatalog();
    suppliers = await listSuppliers();
  } catch (error) {
    aviso = error instanceof StoreError ? error.message : "No se pudo actualizar la lista. Si acabas de guardar, el cambio sigue en el catálogo.";
  }
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <PageHeader
        title="Catálogo"
        lede="Materias primas y material de empaque. Alérgeno y empaque se indican al crear el producto. Cada recepción crea un lote distinto."
      />
      <Banner code={params.ok} error={params.error} />
      {aviso ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {aviso}
        </p>
      ) : null}
      {admin ? <ProductForm /> : null}
      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="sheet">
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Unidad</th>
              <th>Tipo</th>
              <th>Alérgeno</th>
              <th>Lotes</th>
              {admin ? <th>Acción</th> : null}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td className="font-mono">{product.code}</td>
                <td>{product.name}</td>
                <td>
                  {product.unit}
                  {product.measure === "m" ? <span className="mt-1 block text-xs text-stone-500">Se recibe en metros por rollo.</span> : null}
                </td>
                <td>{product.packaging ? "Empaque" : "Materia prima"}</td>
                <td>{product.allergen ? <AllergenMark /> : <span className="text-sm text-stone-500">No</span>}</td>
                <td className="tabular-nums">{product.lots}</td>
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

      <section className="grid gap-4">
        <div>
          <h2 className="text-lg font-semibold">Proveedores</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-700">
            La recepción elige el proveedor de esta lista. Si se elimina uno, las entradas ya registradas conservan el nombre.
          </p>
        </div>
        {admin ? (
          <form action={crearProveedor} className="panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="text-sm font-medium">
              Nombre del proveedor
              <input className="field" name="name" required maxLength={120} placeholder="Nombre de la empresa" />
            </label>
            <button className="btn" type="submit">
              Agregar proveedor
            </button>
          </form>
        ) : null}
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
                {suppliers.map((supplier) => (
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
      </section>
    </div>
  );
}
