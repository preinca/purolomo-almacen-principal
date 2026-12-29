import Link from "next/link";
import { AvailabilitySummary, measureAvailability, RemainingMeter } from "@/components/availability";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatInt, formatPct, formatPiezas, formatQty } from "@/lib/format";
import { ALERT_DAYS } from "@/lib/warehouse";
import { getExpirations } from "@/lib/store";
import type { LotRow } from "@/lib/types";

export default async function VencimientosPage() {
  const data = await getExpirations();
  const rows = [...data.expired, ...data.soon, ...data.later];
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-6">
      <PageHeader
        title="Vencimientos"
        lede={`FEFO saca primero el lote vigente que vence antes. La alerta cubre ${ALERT_DAYS} días. El porcentaje reparte el saldo que todavía está en el almacén.`}
      />
      {rows.length > 0 ? <AvailabilitySummary rows={rows} title="Disponible" showReceivedPct={false} /> : null}
      <LotTable title="Vencidos" rows={data.expired} all={rows} empty="No hay lotes vencidos con saldo." />
      <LotTable title={`Por vencer en ${ALERT_DAYS} días`} rows={data.soon} all={rows} empty="No hay lotes dentro de la ventana de alerta." />
      <LotTable title="Vigentes" rows={data.later} all={rows} empty="No hay lotes con vencimiento más lejano." />
    </div>
  );
}

function sectionCaption(rows: LotRow[], all: LotRow[]) {
  if (rows.length === 0) return "0,0% del disponible · 0 kg";
  const mixed = all.some((row) => row.measure === "m") && all.some((row) => row.measure !== "m");
  const bits: string[] = [];
  for (const kind of ["kg", "m"] as const) {
    const universe = all.filter((row) => (row.measure === "m") === (kind === "m"));
    const subset = rows.filter((row) => (row.measure === "m") === (kind === "m"));
    if (!universe.length || !subset.length) continue;
    const measured = measureAvailability(universe);
    const part = measured.parts.find((item) => item.status === subset[0].status);
    const amount = measured.uniform ? `${formatInt(part?.amount ?? 0)} ${measured.unitLabel}` : formatQty(part?.amount ?? 0, kind);
    const noun = mixed && kind === "m" ? "de los metros" : "del disponible";
    let line = `${formatPct(part?.pct ?? 0)} ${noun} · ${amount}`;
    if (kind === "m" && measured.uniform) {
      line += ` · ${formatQty(subset.reduce((sum, row) => sum + row.weightAvailable, 0), "m")}`;
    }
    bits.push(line);
  }
  return bits.join(" · ");
}

function LotTable({
  title,
  rows,
  all,
  empty,
}: {
  title: string;
  rows: LotRow[];
  all: LotRow[];
  empty: string;
}) {
  return (
    <section className="overflow-x-auto rounded-xl border border-line bg-card">
      <h2 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 pt-4 font-semibold">
        <span>{title}</span>
        <span className="text-sm font-normal tabular-nums text-stone-700">
          {sectionCaption(rows, all)}
        </span>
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
                  {row.allergen ? <span className="mt-1 block"><AllergenMark /></span> : null}
                </td>
                <td className="tabular-nums">
                  <RemainingMeter available={row.unitsAvailable} received={row.unitsReceived} status={row.status} />
                  <span className="mt-1 block text-xs text-stone-700">
                    {formatPiezas(row.unitsAvailable)} de {formatPiezas(row.unitsReceived)} {row.unit}
                  </span>
                  <span className="block text-xs text-stone-600">{formatQty(row.weightAvailable, row.measure)}</span>
                </td>
                <td>
                  {formatDate(row.expiresAt)}
                  <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                </td>
                <td className="font-mono text-xs">{row.locations.map((location) => (location.shared ? `${location.locationId} sobrante` : location.locationId)).join(", ")}</td>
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
