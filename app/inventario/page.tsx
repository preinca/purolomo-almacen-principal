import Link from "next/link";
import { AvailabilitySummary, RemainingMeter } from "@/components/availability";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { describeLocations, expiryPhrase, formatDate, formatInt, formatQty } from "@/lib/format";
import { getLots } from "@/lib/store";

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const params = await searchParams;
  const query = params.q ?? "";
  const rows = await getLots(query);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-6">
      <PageHeader title="Inventario" lede="Cada lote conserva su identidad. El porcentaje es el saldo que sigue disponible sobre lo recibido." />
      <form className="flex flex-wrap gap-2" action="/inventario">
        <label className="sr-only" htmlFor="q">
          Buscar
        </label>
        <input id="q" className="field mt-0 max-w-md" name="q" defaultValue={query} placeholder="Lote, producto o ubicación" />
        <button className="btn" type="submit">
          Buscar
        </button>
      </form>
      {rows.length > 0 ? <AvailabilitySummary rows={rows} title={query ? "Disponible en esta búsqueda" : "Disponible"} /> : null}
      <div className="overflow-x-auto rounded-xl border border-line bg-card">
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
  const title = single?.pallet != null ? `P${String(single.pallet).padStart(2, "0")} ${summary.title}` : summary.title;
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
