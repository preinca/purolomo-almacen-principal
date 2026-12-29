import Link from "next/link";
import QRCode from "qrcode";
import { AllergenMark } from "@/components/allergen-mark";
import { Banner } from "@/components/banner";
import { PageHeader } from "@/components/page-header";
import { PartialLabelCard } from "@/components/partial-label-card";
import { TrayActions } from "@/components/tray-actions";
import { puedeAprobarSalida } from "@/lib/acceso";
import { destinoLabel } from "@/lib/destinos";
import { cifrasPaleta, formatLocation, formatPiezas, formatQty, formatWhen } from "@/lib/format";
import { partialQrPayload } from "@/lib/qr";
import { getExitTray, getPartialLabel } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function BandejaPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string; etiqueta?: string }>;
}) {
  const sesion = await exigirSesion();
  const aprueba = puedeAprobarSalida(sesion.rango);
  const params = await searchParams;
  const tray = await getExitTray();
  const parcial = params.etiqueta ? await getPartialLabel(params.etiqueta) : null;
  const parcialQr = parcial ? await QRCode.toDataURL(partialQrPayload(parcial), { margin: 1, width: 240, errorCorrectionLevel: "M" }) : null;

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <PageHeader
        title="Bandeja de salida"
        lede="Las paletas marcadas para salir esperan aquí. Calidad las aprueba con el destino marcado, o las rechaza y entonces vuelven al inventario. Por ahora el administrador también puede hacerlo."
      />
      <Banner code={params.ok} error={params.error} />
      {parcial && parcialQr ? <PartialLabelCard label={{ ...parcial, qr: parcialQr }} /> : null}
      {tray.pending.length === 0 ? (
        <p className="panel text-sm text-stone-700">No hay salidas esperando aprobación.</p>
      ) : (
        <section className="grid gap-3">
          {tray.pending.map((item) => (
            <article key={item.id} className="panel grid gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {item.productCode} · {item.productName}
                  </p>
                  {item.allergen ? (
                    <p className="mt-1">
                      <AllergenMark />
                    </p>
                  ) : null}
                  <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${item.lotId}`}>
                    {item.lotId}
                  </Link>
                  <p className="mt-1 text-sm text-stone-600">
                    {item.shared ? "Sobrante · comparte casillero" : item.pallet != null ? `Paleta ${cifrasPaleta(item.pallet)}` : "Paleta"}
                    {" · "}
                    {destinoLabel(item.destination)}
                  </p>
                </div>
                <p className="text-right text-sm tabular-nums">
                  {formatPiezas(item.units)} {item.unit}
                  <span className="mt-1 block text-xs text-stone-600">{formatQty(item.weight, item.measure)}</span>
                </p>
              </div>
              <p className="text-sm">
                <span className="font-mono font-semibold">{item.locationId}</span>
                <span className="mt-1 block text-stone-600">{formatLocation(item.locationId)}</span>
              </p>
              <p className="text-sm text-stone-600">
                La marcó {item.requestedBy} · {formatWhen(item.requestedAt)}
              </p>
              {item.observation ? <p className="text-sm">Observación: {item.observation}</p> : null}
              {aprueba ? <TrayActions id={item.id} blocked={!item.available} /> : <p className="text-sm text-stone-600">Espera la aprobación de Calidad.</p>}
            </article>
          ))}
        </section>
      )}
      {tray.recent.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="font-semibold">Últimas decisiones</h2>
          {tray.recent.map((item) => (
            <article key={item.id} className="panel grid gap-1 text-sm">
              <p className="font-semibold">
                {item.status === "aprobada" ? "Aprobada" : item.devuelta ? "Rechazada" : "Descartada"} · {item.productCode} · {item.productName}
              </p>
              <p>
                <span className="font-mono">{item.lotId}</span>
                {" · "}
                <span className="font-mono">{item.locationId}</span>
                {" · "}
                {destinoLabel(item.destination)}
                {" · "}
                <span className="tabular-nums">
                  {formatPiezas(item.units)} {item.unit}
                </span>
              </p>
              <p className="text-stone-600">
                {item.decidedBy ?? "Calidad"} · {item.decidedAt ? formatWhen(item.decidedAt) : ""}
              </p>
              {item.observation ? <p>Observación: {item.observation}</p> : null}
            </article>
          ))}
        </section>
      ) : null}
    </div>
  );
}
