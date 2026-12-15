import Link from "next/link";
import { AvailabilitySummary, RemainingMeter } from "@/components/availability";
import { BusquedaInventario } from "@/components/busqueda-inventario";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { cifrasPaleta, describeLocations, expiryPhrase, formatDate, formatInt, formatQty } from "@/lib/format";
import { getInventario } from "@/lib/store";

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const params = await searchParams;
  const query = params.q ?? "";
  const { rows, balance, opciones } = await getInventario(query);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-6">
      <PageHeader title="Inventario" lede="Cada lote conserva su identidad. El porcentaje es el saldo que sigue disponible sobre lo recibido." />
      <BusquedaInventario query={query} opciones={opciones} />
      {rows.length > 0 ? <AvailabilitySummary rows={rows} title={query ? "Disponible en esta búsqueda" : "Disponible"} balance={balance} /> : null}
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
                {row.allergen ? <p className="mt-1"><AllergenMark /></p> : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Disponible</p>
                  <RemainingMeter available={row.unitsAvailable} received={row.unitsReceived} status={row.status} />
                  <p className="mt-1 text-xs text-stone-700">
                    {formatInt(row.unitsAvailable)} de {formatInt(row.unitsReceived)} {row.unit}
                  </p>
                  <p className="text-xs text-stone-600">{formatQty(row.weightAvailable, row.measure)}</p>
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
                    {row.allergen ? <span className="mt-1 block"><AllergenMark /></span> : null}
                  </td>
                  <td className="tabular-nums">
                    <RemainingMeter available={row.unitsAvailable} received={row.unitsReceived} status={row.status} />
                    <span className="mt-1 block text-xs text-stone-700">
                      {formatInt(row.unitsAvailable)} de {formatInt(row.unitsReceived)} {row.unit}
                    </span>
                    <span className="block text-xs text-stone-600">{formatQty(row.weightAvailable, row.measure)}</span>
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
    </div>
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
