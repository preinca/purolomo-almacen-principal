import QRCode from "qrcode";
import { LabelBrowser } from "@/components/label-browser";
import { PageHeader } from "@/components/page-header";
import { lotQrPayload } from "@/lib/qr";
import { getLabels } from "@/lib/store";

export default async function EtiquetasPage() {
  const labels = await getLabels();
  const cards = await Promise.all(
    labels.map(async (label) => ({
      ...label,
      qr: await QRCode.toDataURL(lotQrPayload(label.lotId, label.locationId, label.pallet), { margin: 1, width: 240, errorCorrectionLevel: "M" }),
    })),
  );
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Buscar Etiquetas"
        lede="Busca la etiqueta de una paleta por lote, producto o ubicación. Cada una conserva el QR de su recepción."
      />
      <LabelBrowser labels={cards} />
    </div>
  );
}
