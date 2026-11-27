import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ReceiveForm } from "@/components/receive-form";
import { formatInt } from "@/lib/format";
import { getReceptionContext } from "@/lib/store";

export default function RecepcionPage() {
  const data = getReceptionContext();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader
        title="Recepción"
        lede="Indica los kilos totales y cómo se acomodan las paletas. El sistema calcula el peso de cada una y genera todas las etiquetas para imprimirlas juntas."
      />
      <p className="text-sm text-stone-700">
        Libres {formatInt(data.capacity.free)} · Bloqueadas {formatInt(data.capacity.blocked)} · En pasillo {formatInt(data.pasillo)}
      </p>
      {data.products.length === 0 ? (
        <p className="panel text-sm">
          Primero agrega un producto en el <Link className="font-semibold text-copper hover:underline" href="/productos">catálogo</Link>.
        </p>
      ) : (
        <ReceiveForm products={data.products} suggestion={data.suggestion} today={data.today} freeSlots={data.capacity.free} />
      )}
    </div>
  );
}
