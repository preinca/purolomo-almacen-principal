import { LabelBrowser } from "@/components/label-browser";
import { PageHeader } from "@/components/page-header";

export default function EtiquetasPage() {
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Buscar Etiquetas"
        lede="Escribe el lote, el código o el casillero y pulsa Buscar. El QR se prepara solo cuando abres una etiqueta."
      />
      <LabelBrowser />
    </div>
  );
}
