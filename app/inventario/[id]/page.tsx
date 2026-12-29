import Link from "next/link";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { AllergenMark } from "@/components/allergen-mark";
import { Banner } from "@/components/banner";
import { LabelCard } from "@/components/label-card";
import { PlacementList } from "@/components/placement-list";
import { PrintButton } from "@/components/print-button";
import { ImpresoPill, StatusPill } from "@/components/status-pill";
import { StockPlaces } from "@/components/stock-places";
import { expiryPhrase, formatDate, formatPiezas, formatQty, formatLocation, formatWhen, medidaDe, movementLabel } from "@/lib/format";
import { BotonPlanilla } from "@/components/boton-planilla";
import { enlacePlanilla } from "@/lib/planilla-enlace";
import { lotQrPayload } from "@/lib/qr";
import { getLotDetail, getResumenEliminacionLote, listOcupacion } from "@/lib/store";
import { EliminarLote } from "@/components/eliminar-lote";
import { exigirSesion } from "@/lib/usuarios";
import type { LotStatus } from "@/lib/types";

export default async function LotPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const sesion = await exigirSesion();
  const { id } = await params;
  const query = await searchParams;
  const detail = await getLotDetail(decodeURIComponent(id));
  if (!detail) notFound();
  const resumenEliminacion = sesion.rango === "administrador" ? await getResumenEliminacionLote(detail.lot.id) : null;
  const measure = medidaDe(detail.product);
  const labels = detail.stocks.length
    ? await Promise.all(
        detail.stocks.map(async (stock) => ({
          key: stock.stockId,
          locationId: stock.locationId,
          units: stock.units,
          weight: stock.weight,
          weightPerUnit: stock.weightPerUnit,
          pallet: stock.pallet,
          shared: stock.shared === true,
          qr: await QRCode.toDataURL(lotQrPayload(detail.lot.id, stock.locationId, stock.shared ? 0 : stock.pallet), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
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
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-4xl gap-6">
      <p className="no-print text-sm">
        <Link href="/inventario" className="font-semibold text-copper hover:underline">
          Inventario
        </Link>
      </p>
      <Banner code={query.ok} error={query.error} />
      <header className="no-print flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3 sm:block">
            <p className="font-mono text-sm text-stone-600">{detail.product.code}</p>
            <span className="flex flex-col items-end gap-1.5 sm:hidden">
              <StatusPill status={detail.status} />
              <ImpresoPill veces={detail.impresiones} />
            </span>
          </div>
          <h1 className="break-words text-2xl font-semibold">{detail.product.name}</h1>
          {detail.product.allergen || detail.lot.allergen ? <p className="mt-2"><AllergenMark /></p> : null}
          <p className="mt-1 text-sm text-stone-600">
            Lote asignado <span className="break-all font-mono text-lg font-semibold text-stone-900">{detail.lot.impreso ?? detail.lot.id}</span>
          </p>
          {detail.lot.numerosRecepcion?.length ? (
            <p className="mt-1 text-sm text-stone-600">
              {detail.lot.numerosRecepcion.length === 1 ? "Número de Recepción" : "Números de Recepción"}{" "}
              <span className="font-mono text-lg font-semibold tabular-nums text-stone-900">{detail.lot.numerosRecepcion.join(", ")}</span>
            </p>
          ) : null}
          {detail.lot.lotesReales?.length ? (
            <div className="mt-1 text-sm text-stone-600">
              <p>{detail.lot.lotesReales.length === 1 ? "Lote real" : "Lotes reales"}</p>
              <ul className="mt-1 grid gap-1">
                {detail.lot.lotesReales.map((lote) => (
                  <li key={lote} className="break-all font-mono text-lg font-semibold text-stone-900">{lote}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <span className="hidden flex-col items-end gap-1.5 sm:flex">
          <StatusPill status={detail.status} />
          <ImpresoPill veces={detail.impresiones} />
        </span>
      </header>
      {detail.lot.liberado === false ? (
        <p className="no-print rounded-md border border-[#8a6a10] bg-[#fbf6e8] px-3 py-2 text-sm text-[#5c4810]">
          Este lote está retenido. No se despacha ni se mueve hasta que el administrador lo libere. El descarte sí está permitido.
        </p>
      ) : null}
      <section className="no-print grid gap-3 sm:grid-cols-3">
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">Disponible</p>
          <p className="mt-1 break-words text-xl font-semibold tabular-nums sm:text-2xl">
            {formatPiezas(detail.unitsAvailable)} {detail.product.unit}
          </p>
          <p className="text-sm text-stone-600">{formatQty(detail.weightAvailable, measure)}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">Vencimiento</p>
          <p className="mt-1 text-xl font-semibold sm:text-2xl">{formatDate(detail.lot.expiresAt)}</p>
          <p className="text-sm text-stone-600">{expiryPhrase(detail.lot.expiresAt)}</p>
        </article>
        <article className="panel">
          <p className="text-xs uppercase tracking-wide text-stone-500">FEFO</p>
          <p className="mt-1 text-xl font-semibold sm:text-2xl">{detail.fefoPriority === 1 ? "Primero" : detail.fefoPriority ? `${detail.fefoPriority}°` : "—"}</p>
          <p className="text-sm text-stone-600">{detail.enBandeja && detail.fefoPriority == null ? "Se encuentra en la bandeja de salida." : fefoText(detail.status, detail.fefoPriority)}</p>
        </article>
      </section>
      {detail.stocks.length === 0 ? (
        <section className="no-print panel">
          <h2 className="font-semibold">Ubicación y saldo</h2>
          <p className="mt-2 text-sm">Este lote no tiene saldo.</p>
        </section>
      ) : (
        <StockPlaces stocks={detail.stocks} lotId={detail.lot.id} ocupacion={await listOcupacion()} />
      )}
      <div className="no-print grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
        <BotonPlanilla href={enlacePlanilla(detail.lot.id)} className="btn w-full sm:w-auto">
          Imprimir planillas
        </BotonPlanilla>
        {sesion.rango === "administrador" ? (
          <Link href={`/inventario/${encodeURIComponent(detail.lot.id)}/editar`} className="btn-quiet w-full sm:w-auto">
            Editar Recepción
          </Link>
        ) : null}
        {resumenEliminacion ? <EliminarLote resumen={resumenEliminacion} /> : null}
        {detail.stocks.length > 0 ? <PrintButton modo="lista" label="Imprimir lista de ubicación" className="w-full sm:w-auto" /> : null}
      </div>
      <p className="no-print text-sm text-stone-600">Cada paleta sale en su hoja del formulario 22-LIF-018, con el QR. Se abre la impresión para mandarla a la impresora.</p>
      {detail.stocks.length > 0 ? (
        <PlacementList
          productName={detail.product.name}
          allergen={detail.lot.allergen === true || detail.product.allergen === true}
          lotId={detail.lot.id}
          receivedAt={detail.lot.receivedAt}
          documentRef={detail.lot.proveedor || detail.lot.documentRef}
          rows={detail.stocks.map((stock) => ({ pallet: stock.pallet, locationId: stock.locationId, shared: stock.shared === true }))}
        />
      ) : null}
      <div className="print-sheet grid gap-4">
        {labels.map((label) => (
          <LabelCard
            key={label.key}
            label={{
              id: label.key,
              lotId: detail.lot.id,
              locationId: label.locationId ?? "Sin saldo",
              productCode: detail.product.code,
              productName: detail.product.name,
              unit: detail.product.unit,
              units: label.units,
              weightPerUnit: label.weightPerUnit,
              weight: label.weight,
              pallet: label.pallet,
              palletCount: detail.lot.palletCount ?? null,
              receivedAt: detail.lot.receivedAt,
              expiresAt: detail.lot.expiresAt,
              documentRef: detail.lot.proveedor || detail.lot.documentRef,
              allergen: detail.lot.allergen === true || detail.product.allergen === true,
              measure,
              shared: "shared" in label ? label.shared === true : false,
              qr: label.qr,
            }}
          />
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
                {formatPiezas(movement.units)} · {formatQty(movement.weight, measure)}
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
