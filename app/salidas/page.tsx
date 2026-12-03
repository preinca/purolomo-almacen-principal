import Link from "next/link";
import QRCode from "qrcode";
import { Banner } from "@/components/banner";
import { DestinationPicker } from "@/components/destination-picker";
import { DispatchPicker } from "@/components/dispatch-picker";
import { ExitScanner } from "@/components/exit-scanner";
import { FefoExit } from "@/components/fefo-exit";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { PartialLabelCard } from "@/components/partial-label-card";
import { StatusPill } from "@/components/status-pill";
import { puedeSalida } from "@/lib/acceso";
import { esDestino } from "@/lib/destinos";
import { expiryPhrase, formatDate, formatInt, formatQty, formatLocation } from "@/lib/format";
import { partialQrPayload } from "@/lib/qr";
import { getDispatch, getPartialLabel } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function SalidasPage({ searchParams }: { searchParams: Promise<{ producto?: string; destino?: string; ok?: string; error?: string; etiqueta?: string }> }) {
  const sesion = await exigirSesion();
  const opera = puedeSalida(sesion.rango);
  const params = await searchParams;
  const destino = params.destino && esDestino(params.destino) ? params.destino : null;
  const parcial = params.etiqueta ? await getPartialLabel(params.etiqueta) : null;
  const parcialQr = parcial ? await QRCode.toDataURL(partialQrPayload(parcial), { margin: 1, width: 240, errorCorrectionLevel: "M" }) : null;
  const data = await getDispatch(destino && destino !== "descarte" ? (params.producto ?? null) : null);
  const active = data.rows.filter((row) => !row.expired);
  const expired = data.rows.filter((row) => row.expired);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <PageHeader title="Salidas" lede="Elige el destino. La paleta queda en la bandeja y sale del inventario cuando Calidad la aprueba." />
      <DestinationPicker selected={destino} producto={data.product?.id ?? null} />
      <Banner code={params.ok} error={params.error} />
      {parcial && parcialQr ? <PartialLabelCard label={{ ...parcial, qr: parcialQr }} /> : null}
      {destino === "descarte" ? (
        opera ? <ExitScanner destination="descarte" /> : <p className="panel text-sm text-stone-700">Puedes ver el descarte. Marcar la salida corresponde al pesador.</p>
      ) : destino ? (
        <>
          <DispatchPicker products={data.products} selected={data.product?.id ?? ""} destino={destino} />
          {opera ? <ExitScanner destination={destino} /> : <p className="text-sm text-stone-700">Puedes consultar las salidas. Marcarlas corresponde al pesador, y Calidad las aprueba en la bandeja.</p>}
          <section className="grid gap-3">
            <h2 className="font-semibold">{data.product ? `${data.product.code} · ${data.product.name}` : "Materias primas en orden FEFO"}</h2>
            {active.length === 0 ? (
              <p className="panel text-sm text-stone-700">No hay saldo vigente para despachar.</p>
            ) : (
              active.map((row) => (
                <article key={row.stockId} className={`panel grid gap-3 ${row.priority === 1 ? "ring-2 ring-orange-300" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">{row.priority === 1 ? "Primero" : `${row.priority}°`}</p>
                      <p className="mt-1 font-semibold">
                        {row.productCode} · {row.productName}
                      </p>
                      {row.allergen ? <p className="mt-1"><AllergenMark /></p> : null}
                      <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${row.lotId}`}>
                        {row.lotId}
                      </Link>
                    </div>
                    <p className="text-right text-sm tabular-nums">
                      {formatInt(row.units)} {row.unit}
                      <span className="mt-1 block text-xs text-stone-600">{formatQty(row.weight, row.measure)}</span>
                    </p>
                  </div>
                  <p className="text-sm">
                    <span className="font-mono font-semibold">{row.locationId}</span>
                    <span className="mt-1 block text-stone-600">{row.shared ? "Sobrante · comparte casillero. " : ""}{formatLocation(row.locationId)}</span>
                  </p>
                  <p className="text-sm">
                    Vence {formatDate(row.expiresAt)}
                    <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                  </p>
                  {opera ? (
                    row.units > 0 ? (
                      <>
                        {row.reserved ? <p className="text-sm text-stone-600">Parte de esta paleta ya espera en la bandeja.</p> : null}
                        <FefoExit destino={destino} productId={row.productId} stockId={row.stockId} lotId={row.lotId} max={row.units} />
                      </>
                    ) : (
                      <p className="text-sm text-stone-600">Esta paleta espera en la bandeja de salida.</p>
                    )
                  ) : null}
                </article>
              ))
            )}
          </section>
          {expired.length > 0 ? (
            <section className="grid gap-3">
              <h2 className="font-semibold">Fuera de despacho</h2>
              {expired.map((row) => (
                <article key={row.stockId} className="panel grid gap-1 text-sm">
                  <p className="font-semibold">
                    {row.productCode} · {row.productName}
                  </p>
                  {row.allergen ? <p className="mt-1"><AllergenMark /></p> : null}
                  <p className="font-mono">{row.lotId}</p>
                  <p>
                    <span className="font-mono font-semibold">{row.locationId}</span>
                    <span className="mt-1 block text-stone-600">{row.shared ? "Sobrante · comparte casillero. " : ""}{formatLocation(row.locationId)}</span>
                  </p>
                  <p className="tabular-nums">
                    {formatInt(row.units)} {row.unit} · vence {formatDate(row.expiresAt)}
                  </p>
                  <StatusPill status="vencido" />
                </article>
              ))}
            </section>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-stone-700">Elige Producción, Préstamo, Venta o Descarte para continuar.</p>
      )}
    </div>
  );
}
