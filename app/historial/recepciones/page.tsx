import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatInt, formatQty, formatLocation, formatWhen } from "@/lib/format";
import { getHistory } from "@/lib/store";

export default async function RecepcionesPage() {
  const rows = await getHistory("entrada");
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title="Historial de recepciones" lede="Todas las entradas registradas, de la más reciente a la más antigua." />
      {rows.length === 0 ? (
        <p className="text-sm text-stone-700">Todavía no hay recepciones.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="sheet min-w-[860px]">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Lote</th>
                <th>Materia prima</th>
                <th>Ubicación</th>
                <th>Cantidad</th>
                <th>Proveedor</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap">{formatWhen(row.createdAt)}</td>
                  <td>
                    <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${row.lotId}`}>
                      {row.lotId}
                    </Link>
                  </td>
                  <td>
                    {row.productCode} · {row.productName}
                  </td>
                  <td>
                    <span className="font-mono">{row.locationId}</span>
                    <span className="mt-1 block text-xs text-stone-600">{formatLocation(row.locationId)}</span>
                  </td>
                  <td className="tabular-nums">
                    {formatInt(row.units)} {row.unit}
                    <span className="mt-1 block text-xs text-stone-600">{formatQty(row.weight, row.measure)}</span>
                    {row.note.startsWith("Paleta") ? <span className="mt-1 block text-xs text-stone-600">{row.note}</span> : null}
                  </td>
                  <td>{row.documentRef || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
