import Link from "next/link";
import { AllergenMark } from "@/components/allergen-mark";
import { LiberarLote } from "@/components/liberar-lote";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { describeLocations, expiryPhrase, formatDate, formatPiezas, formatQty } from "@/lib/format";
import { getLotesRetenidos } from "@/lib/store";
import { exigirRango } from "@/lib/usuarios";

export default async function RetenidosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await exigirRango(["administrador"]);
  const query = await searchParams;
  const lotes = await getLotesRetenidos();
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <PageHeader
        title="Lotes retenidos"
        lede="Estos lotes ya están ubicados y tienen planilla, pero no se despachan ni se mueven hasta que los liberes. El descarte sigue permitido."
      />
      {query.ok ? (
        <p role="status" className="rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm text-[#143d2c]">
          El lote <span className="font-mono font-semibold">{query.ok}</span> quedó liberado. Ya se puede despachar y mover.
        </p>
      ) : null}
      {query.error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {query.error}
        </p>
      ) : null}
      {lotes.length === 0 ? (
        <p className="panel text-sm text-stone-700">No hay lotes retenidos.</p>
      ) : (
        <ul className="grid gap-3">
          {lotes.map((lote) => {
            const lugar = describeLocations(lote.locations);
            const paletas = lote.locations.filter((lugarItem) => !lugarItem.shared).length;
            return (
              <li key={lote.id} className="panel grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/inventario/${encodeURIComponent(lote.id)}`} className="font-mono text-lg font-semibold text-copper hover:underline">
                      {lote.id}
                    </Link>
                    <StatusPill status={lote.status} />
                    {lote.allergen ? <AllergenMark /> : null}
                  </div>
                  <p className="mt-1 font-semibold">
                    {lote.productCode} · {lote.productName}
                  </p>
                  <p className="mt-1 text-sm text-stone-700">
                    Recibido {formatDate(lote.receivedAt)} · vence {formatDate(lote.expiresAt)} · {expiryPhrase(lote.expiresAt)}
                  </p>
                  <p className="mt-1 text-sm tabular-nums">
                    {formatPiezas(lote.unitsAvailable)} {lote.unit} · {formatQty(lote.weightAvailable, lote.measure)}
                    {paletas > 0 ? ` · ${paletas} ${paletas === 1 ? "paleta" : "paletas"}` : ""}
                  </p>
                  <p className="mt-1 text-sm font-medium">{lugar.title}</p>
                  {lugar.lines.map((line) => (
                    <p key={line} className="text-sm text-stone-600">
                      {line}
                    </p>
                  ))}
                </div>
                <LiberarLote lotId={lote.id} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
