import Link from "next/link";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { Banner } from "@/components/banner";
import { PrintButton } from "@/components/print-button";
import { RelocateForm } from "@/components/relocate-form";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatInt, formatKg, formatLocation, formatWhen, movementLabel } from "@/lib/format";
import { lotQrPayload } from "@/lib/qr";
import { getLotDetail } from "@/lib/store";
import type { LotStatus } from "@/lib/types";

export default async function LotPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const detail = getLotDetail(decodeURIComponent(id));
  if (!detail) notFound();
  const labels = detail.stocks.length
    ? await Promise.all(
        detail.stocks.map(async (stock) => ({
          key: stock.stockId,
          locationId: stock.locationId,
          units: stock.units,
          weight: stock.weight,
          weightPerUnit: stock.weightPerUnit,
          pallet: stock.pallet,
          qr: await QRCode.toDataURL(lotQrPayload(detail.lot.id, stock.locationId, stock.pallet), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
        })),
      )
    : [
        {
          key: "sin-saldo",
          locationId: null as string | null,
          units: detail.lot.unitsReceived,
          weight: detail.movements.filter((movement) => movement.type === "entrada").reduce((sum, movement) => sum + movement.weight, 0),
          weightPerUnit: detail.lot.weightPerUnit,
          pallet: null as number | null,
          qr: await QRCode.toDataURL(detail.lot.id, { margin: 1, width: 240, errorCorrectionLevel: "M" }),
        },
      ];
  const receivedWeight = detail.movements.filter((movement) => movement.type === "entrada").reduce((sum, movement) => sum + movement.weight, 0);
  const severalPallets = (detail.lot.palletCount ?? 0) > 1;
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <p className="no-print text-sm">
        <Link href="/inventario" className="font-semibold text-copper hover:underline">
          Inventario
        </Link>
      </p>
      <Banner code={query.ok} error={query.error} />
      <header className="no-print flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-sm text-stone-600">{detail.product.code}</p>
          <h1 className="text-2xl font-semibold">{detail.product.name}</h1>
          <p className="mt-1 font-mono text-lg">{detail.lot.id}</p>
        </div>
        <StatusPill status={detail.status} />
      </header>
      <section className="no-print grid gap-3 sm:grid-cols-3">
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">Disponible</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {formatInt(detail.unitsAvailable)} {detail.product.unit}
          </p>
          <p className="text-sm text-stone-600">{formatKg(detail.weightAvailable)}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">Vencimiento</p>
          <p className="mt-1 text-2xl font-semibold">{formatDate(detail.lot.expiresAt)}</p>
          <p className="text-sm text-stone-600">{expiryPhrase(detail.lot.expiresAt)}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">FEFO</p>
          <p className="mt-1 text-2xl font-semibold">{detail.fefoPriority === 1 ? "Primero" : detail.fefoPriority ? `${detail.fefoPriority}°` : "—"}</p>
          <p className="text-sm text-stone-600">{fefoText(detail.status, detail.fefoPriority)}</p>
        </article>
      </section>
      <section className="no-print panel">
        <h2 className="font-semibold">Ubicación y saldo</h2>
        {detail.stocks.length === 0 ? (
          <p className="mt-2 text-sm">Este lote no tiene saldo.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {detail.stocks.map((stock) => (
              <li key={stock.stockId} className="py-3 text-sm">
                <p className="font-mono font-semibold">
                  {stock.pallet != null && severalPallets ? `Paleta ${stock.pallet} · ` : ""}
                  {stock.locationId}
                </p>
                <p>{formatLocation(stock.locationId)}</p>
                <p className="tabular-nums">
                  {formatInt(stock.units)} {detail.product.unit} × {formatKg(stock.weightPerUnit)} · {formatKg(stock.weight)}
                </p>
                {stock.temporary ? <RelocateForm stockId={stock.stockId} lotId={detail.lot.id} suggestion={detail.suggestion} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="no-print">
        <PrintButton label={labels.length > 1 ? "Imprimir todas las etiquetas" : "Imprimir etiqueta"} />
      </div>
      <div className="print-sheet grid gap-6">
      {labels.map((label) => (
        <section key={label.key} className="print-label panel grid gap-4 sm:grid-cols-[220px_1fr]">
          <img src={label.qr} alt={`Código QR del lote ${detail.lot.id}${label.locationId ? ` en ${label.locationId}` : ""}`} width={220} height={220} />
          <div className="text-sm leading-6">
            <p className="text-xs uppercase tracking-wide text-stone-500">Etiqueta de lote</p>
            <p className="font-mono text-2xl font-semibold">{detail.lot.id}</p>
            <p>
              {detail.product.code} · {detail.product.name}
            </p>
            {label.pallet != null && severalPallets ? (
              <p className="font-semibold">
                Paleta {label.pallet} de {detail.lot.palletCount}
              </p>
            ) : null}
            {label.locationId ? (
              <>
                <p className="font-mono text-lg font-semibold">{label.locationId}</p>
                <p>{formatLocation(label.locationId)}</p>
              </>
            ) : (
              <p>Sin ubicación con saldo.</p>
            )}
            <p>
              {label.pallet != null ? "Esta paleta: " : "Recibido: "}
              {formatInt(label.units)} {detail.product.unit} × {formatKg(label.weightPerUnit)}
            </p>
            <p>Peso: {formatKg(label.weight)}</p>
            {severalPallets ? <p>Lote recibido: {formatKg(receivedWeight)}</p> : null}
            <p>Recepción: {formatDate(detail.lot.receivedAt)}</p>
            <p>Vencimiento: {formatDate(detail.lot.expiresAt)}</p>
            {detail.lot.documentRef ? <p>Documento: {detail.lot.documentRef}</p> : null}
            <p className="mt-2 text-stone-600">El QR identifica esta paleta y su ubicación. Al retirar todo su saldo, esa ubicación queda libre.</p>
          </div>
        </section>
      ))}
      </div>
      <section className="no-print panel">
        <h2 className="font-semibold">Historial</h2>
        <ul className="mt-3 divide-y divide-line">
          {detail.movements.map((movement) => (
            <li key={movement.id} className="py-3 text-sm">
              <p className="font-medium">
                {movementLabel(movement.type)} · {formatLocation(movement.locationId)}
              </p>
              <p className="text-stone-600">
                {formatInt(movement.units)} · {formatKg(movement.weight)}
                {movement.note ? ` · ${movement.note}` : ""}
              </p>
              <p className="text-xs text-stone-500">{formatWhen(movement.createdAt)}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function fefoText(status: LotStatus, priority: number | null) {
  if (status === "vencido") return "Fuera del despacho normal.";
  if (status === "agotado") return "Sin saldo para despachar.";
  if (priority === 1) return "Debe salir antes que el resto.";
  if (priority) return `Prioridad ${priority} entre los lotes vigentes.`;
  return "Sin prioridad de salida.";
}
