import { setProductAllergen, setProductPackaging } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { Banner } from "@/components/banner";
import { PageHeader } from "@/components/page-header";
import { ProductForm } from "@/components/product-form";
import { nombreEsAisladoDeSoya } from "@/lib/alergenos";
import { StoreError, getProductCatalog } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sesion = await exigirSesion();
  const params = await searchParams;
  let products: Awaited<ReturnType<typeof getProductCatalog>> = [];
  let aviso = "";
  try {
    products = await getProductCatalog();
  } catch (error) {
    aviso = error instanceof StoreError ? error.message : "No se pudo actualizar la lista. Si acabas de guardar, el producto sigue en el catálogo.";
  }
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader title="Productos" lede="El código identifica la materia prima o el material de empaque. Si es alérgeno, márcala: el aislado de soja queda identificado siempre. Cada recepción crea un lote distinto." />
      <Banner code={params.ok} error={params.error} />
      {aviso ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {aviso}
        </p>
      ) : null}
      {sesion.rango === "administrador" ? <ProductForm /> : null}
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
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const soya = nombreEsAisladoDeSoya(product.name);
              return (
              <tr key={product.id}>
                <td className="font-mono">{product.code}</td>
                <td>{product.name}</td>
                <td>
                  {product.unit}
                  {product.measure === "m" ? <span className="mt-1 block text-xs text-stone-500">Se recibe en metros por rollo.</span> : null}
                </td>
                <td>
                  <p>{product.packaging ? "Empaque" : "Materia prima"}</p>
                  {product.code === "MECM00189" ? (
                    <p className="mt-2 text-xs text-stone-500">Queda como material de empaque.</p>
                  ) : sesion.rango === "administrador" ? (
                    <form action={setProductPackaging} className="mt-2">
                      <input type="hidden" name="productId" value={product.id} />
                      <input type="hidden" name="packaging" value={product.packaging ? "0" : "1"} />
                      <button className="text-sm font-semibold text-copper hover:underline" type="submit">
                        {product.packaging ? "Pasar a materia prima" : "Marcar empaque"}
                      </button>
                    </form>
                  ) : null}
                </td>
                <td>
                  {product.allergen ? <AllergenMark /> : <span className="text-sm text-stone-500">No</span>}
                  {soya ? (
                    <p className="mt-2 text-xs text-stone-500">Queda identificado siempre.</p>
                  ) : sesion.rango === "administrador" ? (
                    <form action={setProductAllergen} className="mt-2">
                      <input type="hidden" name="productId" value={product.id} />
                      <input type="hidden" name="allergen" value={product.allergen ? "0" : "1"} />
                      <button className="text-sm font-semibold text-copper hover:underline" type="submit">
                        {product.allergen ? "Quitar marca" : "Marcar alérgeno"}
                      </button>
                    </form>
                  ) : null}
                </td>
                <td className="tabular-nums">{product.lots}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
