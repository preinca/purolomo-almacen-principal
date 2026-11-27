import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatInt, formatKg, formatLocation } from "@/lib/format";
import { getLots } from "@/lib/store";

export default async function InventarioPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const params = await searchParams;
  const query = params.q ?? "";
  const rows = getLots(query);
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader title="Inventario" lede="Cada lote conserva su identidad. El saldo y la ubicación salen de los movimientos confirmados." />
      <form className="flex flex-wrap gap-2" action="/inventario">
        <label className="sr-only" htmlFor="q">
          Buscar
        </label>
        <input id="q" className="field mt-0 max-w-md" name="q" defaultValue={query} placeholder="Lote, producto o ubicación" />
        <button className="btn" type="submit">
          Buscar
        </button>
      </form>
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
                  </td>
                  <td className="tabular-nums">
                    {formatInt(row.unitsAvailable)} {row.unit}
                    <span className="mt-1 block text-xs text-stone-600">{formatKg(row.weightAvailable)}</span>
                  </td>
                  <td>
                    {formatDate(row.expiresAt)}
                    <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                  </td>
                  <td>
                    {row.locations.length === 0 ? (
                      "Sin saldo"
                    ) : (
                      row.locations.map((location) => (
                        <span key={location.stockId} className="block font-mono text-xs">
                          {location.pallet != null ? `P${String(location.pallet).padStart(2, "0")} ` : ""}
                          {location.locationId} · {formatLocation(location.locationId)}
                        </span>
                      ))
                    )}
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
