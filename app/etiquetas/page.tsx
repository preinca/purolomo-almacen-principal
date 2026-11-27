import Link from "next/link";
import QRCode from "qrcode";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/print-button";
import { formatDate, formatInt, formatKg, formatLocation, formatWhen } from "@/lib/format";
import { lotQrPayload } from "@/lib/qr";
import { getLabels } from "@/lib/store";

export default async function EtiquetasPage() {
  const labels = getLabels();
  const cards = await Promise.all(
    labels.map(async (label) => ({
      ...label,
      qr: await QRCode.toDataURL(lotQrPayload(label.lotId, label.locationId, label.pallet), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
    })),
  );
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Etiquetas"
        lede="Cada paleta de una recepción guarda aquí su etiqueta con el QR de la ubicación. Puedes imprimirlas todas de nuevo cuando haga falta."
      />
      {cards.length === 0 ? (
        <p className="text-sm text-stone-700">Todavía no hay etiquetas. Se crean al registrar una recepción.</p>
      ) : (
        <>
          <div className="no-print">
            <PrintButton label="Imprimir etiquetas" />
          </div>
          <div className="print-sheet grid gap-4">
            {cards.map((label) => (
              <article key={label.id} className="print-label panel grid gap-4 sm:grid-cols-[180px_1fr]">
                <img src={label.qr} alt={`Código QR del lote ${label.lotId} en ${label.locationId}`} width={180} height={180} />
                <div className="text-sm leading-6">
                  <p className="text-xs uppercase tracking-wide text-stone-500">Etiqueta de lote</p>
                  <p className="font-mono text-2xl font-semibold">
                    <Link className="text-copper hover:underline" href={`/inventario/${label.lotId}`}>
                      {label.lotId}
                    </Link>
                  </p>
                  <p>
                    {label.productCode} · {label.productName}
                  </p>
                  {label.pallet != null && (label.palletCount ?? 1) > 1 ? (
                    <p className="font-semibold">
                      Paleta {label.pallet} de {label.palletCount}
                    </p>
                  ) : null}
                  <p className="font-mono text-lg font-semibold">{label.locationId}</p>
                  <p>{formatLocation(label.locationId)}</p>
                  <p>
                    {label.pallet != null ? "Esta paleta: " : "Recibido: "}
                    {formatInt(label.units)} {label.unit} × {formatKg(label.weightPerUnit)}
                  </p>
                  <p>Peso: {formatKg(label.weight)}</p>
                  <p>Recepción: {formatDate(label.receivedAt)}</p>
                  <p>Vencimiento: {formatDate(label.expiresAt)}</p>
                  {label.documentRef ? <p>Documento: {label.documentRef}</p> : null}
                  <p className="text-xs text-stone-500">Guardada {formatWhen(label.createdAt)}</p>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
