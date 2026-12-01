import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { SlotHistory } from "@/components/slot-history";
import { formatLocation } from "@/lib/format";
import { getSlotHistory } from "@/lib/store";
import { parseLocation } from "@/lib/warehouse";

export default async function SlotHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const history = await getSlotHistory(id);
  if (!history) notFound();
  const place = parseLocation(history.id);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title={`Histórico de ${history.id}`}
        lede={`${formatLocation(history.id)}. Materias primas que pasaron por este casillero, con su entrada, su salida o su reubicación.`}
      />
      <p>
        <Link className="text-sm font-semibold text-copper hover:underline" href={`/mapa?rack=${place?.rack ?? 1}`}>
          Volver al mapa
        </Link>
      </p>
      <SlotHistory stays={history.stays} notices={history.notices} />
    </div>
  );
}
