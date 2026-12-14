import { Banner } from "@/components/banner";
import { Catalogo } from "@/components/catalogo";
import { PageHeader } from "@/components/page-header";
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
    [products, suppliers] = await Promise.all([getProductCatalog(), listSuppliers()]);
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
      <Catalogo admin={admin} products={products} suppliers={suppliers} />
    </div>
  );
}
