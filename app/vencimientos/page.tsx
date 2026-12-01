import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatInt, formatLocation } from "@/lib/format";
import { ALERT_DAYS } from "@/lib/warehouse";
import { getExpirations } from "@/lib/store";
import type { LotRow } from "@/lib/types";

export default async function VencimientosPage() {
  const data = await getExpirations();
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader
        title="Vencimientos"
        lede={`FEFO saca primero el lote vigente que vence antes. La alerta cubre ${ALERT_DAYS} días. Un lote vencido queda fuera del despacho normal.`}
      />
      <LotTable title="Vencidos" rows={data.expired} empty="No hay lotes vencidos con saldo." />
      <LotTable title={`Por vencer en ${ALERT_DAYS} días`} rows={data.soon} empty="No hay lotes dentro de la ventana de alerta." />
      <LotTable title="Vigentes" rows={data.later} empty="No hay lotes con vencimiento más lejano." />
    </div>
  );
}

function LotTable({ title, rows, empty }: { title: string; rows: LotRow[]; empty: string }) {
  return (
    <section className="overflow-x-auto rounded-xl border border-line bg-card">
      <h2 className="px-4 pt-4 font-semibold">
        {title} <span className="text-sm font-normal text-stone-500">({rows.length})</span>
      </h2>
      <table className="sheet min-w-[720px]">
        <thead>
          <tr>
            <th>Lote</th>
            <th>Producto</th>
            <th>Saldo</th>
            <th>Vencimiento</th>
            <th>Ubicación</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6}>{empty}</td>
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
                  {row.productCode} · {row.productName}
                </td>
                <td className="tabular-nums">
                  {formatInt(row.unitsAvailable)} {row.unit}
                </td>
                <td>
                  {formatDate(row.expiresAt)}
                  <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                </td>
                <td className="font-mono text-xs">{row.locations.map((location) => location.locationId).join(", ")}</td>
                <td>
                  <StatusPill status={row.status} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  );
}
