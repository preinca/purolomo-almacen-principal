import Link from "next/link";
import { AvailabilitySummary, RemainingMeter } from "@/components/availability";
import { BusquedaInventario } from "@/components/busqueda-inventario";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { cifrasPaleta, describeLocations, expiryPhrase, formatDate, formatInt, formatPiezas, formatQty } from "@/lib/format";
import { productosPorMedida, type ProductoInventario } from "@/lib/inventario-vista";
import { getInventario } from "@/lib/store";
import type { LotRow, Measure } from "@/lib/types";

const PARTE: Record<Measure, string> = {
  kg: "kilos sobre lo recibido",
  m: "metros sobre lo recibido",
  u: "unidades sobre lo recibido",
};

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ q?: string; eliminado?: string }> }) {
  const params = await searchParams;
  const query = params.q ?? "";
  const { rows, balance, opciones } = await getInventario(query);
  const unLote = query.trim() !== "" && rows.length === 1 && rows[0]?.id.toLowerCase() === query.trim().toLowerCase();
  const porProducto = balance == null && !unLote;
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-6">
      <PageHeader
        title="Inventario"
        lede={
          porProducto
            ? "Cada cuadro es una materia prima o un material de empaque. La barra es todo el saldo disponible de ese producto sobre lo recibido."
            : balance
              ? `${balance.productCode} · ${balance.productName}. Estos son sus lotes.`
              : "Este lote conserva su identidad. El porcentaje es el saldo que sigue disponible sobre lo recibido."
        }
      />
      {params.eliminado ? (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
          El lote {params.eliminado} se eliminó. Quedó registrado en los movimientos con el motivo.
        </p>
      ) : null}
      <BusquedaInventario query={query} opciones={opciones} />
      {balance ? (
        <p>
          <Link className="text-sm font-semibold text-copper hover:underline" href="/inventario">
            Volver a los productos
          </Link>
        </p>
      ) : null}
      {rows.length > 0 && !porProducto ? (
        <AvailabilitySummary rows={rows} title={query ? "Disponible en esta búsqueda" : "Disponible"} balance={balance} />
      ) : null}
      {porProducto ? <ListaProductos rows={rows} /> : <ListaLotes rows={rows} />}
    </div>
  );
}

function ListaProductos({ rows }: { rows: LotRow[] }) {
  const materias = productosPorMedida(rows, "kg");
  const metros = productosPorMedida(rows, "m");
  const unidades = productosPorMedida(rows, "u");
  if (materias.length + metros.length + unidades.length === 0) {
    return <p className="rounded-xl border border-line bg-card px-4 py-6 text-sm">No hay materiales con ese criterio.</p>;
  }
  return (
    <div className="grid gap-8">
      {materias.length > 0 ? <SeccionProductos titulo="Materias primas" productos={materias} /> : null}
      {metros.length > 0 || unidades.length > 0 ? (
        <div className="grid gap-6">
          <h2 className="text-lg font-semibold">Material de empaque</h2>
          {metros.length > 0 ? <SeccionProductos titulo={unidades.length > 0 ? "En metros" : "Material de empaque"} productos={metros} ocultarTitulo={unidades.length === 0} /> : null}
          {unidades.length > 0 ? <SeccionProductos titulo={metros.length > 0 ? "En unidades" : "Material de empaque"} productos={unidades} ocultarTitulo={metros.length === 0} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function SeccionProductos({ titulo, productos, ocultarTitulo = false }: { titulo: string; productos: ProductoInventario[]; ocultarTitulo?: boolean }) {
  return (
    <section className="grid gap-3">
      {ocultarTitulo ? null : <h2 className="text-lg font-semibold">{titulo}</h2>}
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card md:hidden">
        {productos.map((producto) => (
          <li key={producto.productId} className="grid gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <ProductoLink producto={producto} />
              <StatusPill status={producto.status} />
            </div>
            <DisponibleProducto producto={producto} />
            <div className="grid grid-cols-2 gap-3">
              <VencimientoProducto producto={producto} />
              <LotesProducto producto={producto} />
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
        <table className="sheet min-w-[760px]">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Disponible</th>
              <th>Vencimiento</th>
              <th>Lotes</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {productos.map((producto) => (
              <tr key={producto.productId}>
                <td>
                  <ProductoLink producto={producto} />
                </td>
                <td className="tabular-nums">
                  <DisponibleProducto producto={producto} />
                </td>
                <td>
                  <VencimientoProducto producto={producto} />
                </td>
                <td>
                  <LotesProducto producto={producto} />
                </td>
                <td>
                  <StatusPill status={producto.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProductoLink({ producto }: { producto: ProductoInventario }) {
  return (
    <div className="min-w-0">
      <Link className="break-all font-mono text-base font-semibold text-copper hover:underline" href={`/inventario?q=${encodeURIComponent(producto.productCode)}`}>
        {producto.productCode}
      </Link>
      <p className="break-words text-sm">{producto.productName}</p>
      {producto.allergen ? (
        <p className="mt-1">
          <AllergenMark />
        </p>
      ) : null}
    </div>
  );
}

function DisponibleProducto({ producto }: { producto: ProductoInventario }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 md:hidden">Disponible</p>
      <RemainingMeter available={producto.disponible} received={producto.recibido} status={producto.status} />
      <p className="mt-1 text-xs text-stone-700">
        {formatQty(producto.disponible, producto.measure)} de {formatQty(producto.recibido, producto.measure)}
      </p>
      <p className="text-xs text-stone-600">{PARTE[producto.measure]}</p>
    </div>
  );
}

function VencimientoProducto({ producto }: { producto: ProductoInventario }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 md:hidden">Vencimiento</p>
      {producto.expiresAt ? (
        <>
          <p className="mt-1 text-sm font-semibold md:mt-0">{formatDate(producto.expiresAt)}</p>
          <p className="text-xs text-stone-600">{expiryPhrase(producto.expiresAt)}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-stone-600 md:mt-0">Sin saldo</p>
      )}
    </div>
  );
}

function LotesProducto({ producto }: { producto: ProductoInventario }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 md:hidden">Lotes</p>
      <p className="mt-1 text-sm font-semibold md:mt-0">
        {formatInt(producto.lotes)} {producto.lotes === 1 ? "lote" : "lotes"}
      </p>
    </div>
  );
}

function ListaLotes({ rows }: { rows: LotRow[] }) {
  return (
    <>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-line bg-card px-4 py-6 text-sm md:hidden">No hay lotes con ese criterio.</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card md:hidden">
          {rows.map((row) => (
            <li key={row.id} className="grid gap-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <Link className="min-w-0 break-all font-mono text-base font-semibold text-copper" href={`/inventario/${row.id}`}>
                  {row.id}
                </Link>
                <StatusPill status={row.status} />
              </div>
              <div className="min-w-0">
                <p className="font-mono text-xs text-stone-600">{row.productCode}</p>
                <p className="break-words text-sm">{row.productName}</p>
                {row.allergen ? (
                  <p className="mt-1">
                    <AllergenMark />
                  </p>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Disponible</p>
                  <RemainingMeter available={row.weightAvailable} received={row.unitsReceived * row.weightPerUnit} status={row.status} />
                  <p className="mt-1 text-xs text-stone-700">
                    {formatQty(row.weightAvailable, row.measure)} de {formatQty(row.unitsReceived * row.weightPerUnit, row.measure)}
                  </p>
                  <p className="text-xs text-stone-600">
                    {formatPiezas(row.unitsAvailable)} de {formatPiezas(row.unitsReceived)} {row.unit}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Vencimiento</p>
                  <p className="mt-1 text-sm font-semibold">{formatDate(row.expiresAt)}</p>
                  <p className="text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</p>
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Ubicación</p>
                <LocationCell locations={row.locations} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="hidden overflow-x-auto rounded-xl border border-line bg-card md:block">
        <table className="sheet min-w-[860px]">
          <thead>
            <tr>
              <th>Lote</th>
              <th>Producto</th>
              <th>Disponible</th>
              <th>Vencimiento</th>
              <th>Ubicación</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6}>No hay lotes con ese criterio.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${row.id}`}>
                      {row.id}
                    </Link>
                  </td>
                  <td>
                    {row.productCode}
                    <span className="mt-1 block text-stone-600">{row.productName}</span>
                    {row.allergen ? (
                      <span className="mt-1 block">
                        <AllergenMark />
                      </span>
                    ) : null}
                  </td>
                  <td className="tabular-nums">
                    <RemainingMeter available={row.weightAvailable} received={row.unitsReceived * row.weightPerUnit} status={row.status} />
                    <span className="mt-1 block text-xs text-stone-700">
                      {formatQty(row.weightAvailable, row.measure)} de {formatQty(row.unitsReceived * row.weightPerUnit, row.measure)}
                    </span>
                    <span className="block text-xs text-stone-600">
                      {formatPiezas(row.unitsAvailable)} de {formatPiezas(row.unitsReceived)} {row.unit}
                    </span>
                  </td>
                  <td>
                    {formatDate(row.expiresAt)}
                    <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                  </td>
                  <td>
                    <LocationCell locations={row.locations} />
                  </td>
                  <td>
                    <StatusPill status={row.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LocationCell({ locations }: { locations: { locationId: string; pallet: number | null }[] }) {
  const summary = describeLocations(locations);
  const single = locations.length === 1 ? locations[0] : null;
  const title = single?.pallet != null ? `P${cifrasPaleta(single.pallet)} ${summary.title}` : summary.title;
  return (
    <div>
      <p className="font-mono text-sm font-semibold">{title}</p>
      {summary.lines.map((line) => (
        <p key={line} className="text-xs text-stone-600">
          {line}
        </p>
      ))}
    </div>
  );
}
