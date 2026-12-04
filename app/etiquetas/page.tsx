import QRCode from "qrcode";
import { LabelBrowser } from "@/components/label-browser";
import { PageHeader } from "@/components/page-header";
import { PartialLabelCard } from "@/components/partial-label-card";
import { lotQrPayload, partialQrPayload } from "@/lib/qr";
import { getLabels, listPartialLabels } from "@/lib/store";

export default async function EtiquetasPage() {
  const labels = await getLabels();
  const parciales = await listPartialLabels();
  const cards = await Promise.all(
    labels.map(async (label) => ({
      ...label,
      qr: await QRCode.toDataURL(lotQrPayload(label.lotId, label.locationId, label.shared ? 0 : label.pallet), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
    })),
  );
  const parcialCards = await Promise.all(
    parciales.map(async (label) => ({
      ...label,
      qr: await QRCode.toDataURL(partialQrPayload(label), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
    })),
  );
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Buscar Etiquetas"
        lede="Busca una paleta por lote, producto o ubicación. Imprimir planillas abre el formulario 22-LIF-018, con el QR, para mandarlo a la impresora."
      />
      {parcialCards.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="font-semibold">Salidas parciales</h2>
          <div className="grid gap-4">
            {parcialCards.map((label) => (
              <PartialLabelCard key={label.id} label={label} />
            ))}
          </div>
        </section>
      ) : null}
      <LabelBrowser labels={cards} />
    </div>
  );
}
