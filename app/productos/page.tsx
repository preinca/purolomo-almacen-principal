import { createProduct } from "@/app/actions";
import { Banner } from "@/components/banner";
import { PageHeader } from "@/components/page-header";
import { getProductCatalog } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function ProductosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sesion = await exigirSesion();
  const params = await searchParams;
  const products = await getProductCatalog();
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader title="Productos" lede="El código de producto identifica la materia prima. Cada recepción crea un lote distinto." />
      <Banner code={params.ok} error={params.error} />
      {sesion.rango === "administrador" ? <form action={createProduct} className="panel grid gap-4 md:grid-cols-4">
        <label className="text-sm font-medium md:col-span-1">
          Código
          <input className="field font-mono" name="code" required maxLength={20} placeholder="MP-0001" />
        </label>
        <label className="text-sm font-medium md:col-span-2">
          Nombre
          <input className="field" name="name" required maxLength={80} placeholder="Nombre de la materia prima" />
        </label>
        <label className="text-sm font-medium">
          Unidad
          <input className="field" name="unit" required maxLength={20} placeholder="saco" />
        </label>
        <div className="md:col-span-4">
          <button className="btn" type="submit">
            Agregar producto
          </button>
        </div>
      </form> : null}
      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="sheet">
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Unidad</th>
              <th>Lotes</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr key={product.id}>
                <td className="font-mono">{product.code}</td>
                <td>{product.name}</td>
                <td>{product.unit}</td>
                <td className="tabular-nums">{product.lots}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
