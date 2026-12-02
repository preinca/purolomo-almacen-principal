import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ReceiveForm } from "@/components/receive-form";
import { formatInt } from "@/lib/format";
import { getReceptionContext } from "@/lib/store";

export default async function RecepcionPage() {
  const data = await getReceptionContext();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader
        title="Recepción"
        lede="Pulsa Iniciar Recepción para registrar la materia prima o el material de empaque. Lo que escribas se conserva en este equipo hasta que registres la entrada o canceles la recepción."
      />
      <p className="text-sm text-stone-700">
        Libres {formatInt(data.capacity.free)} · Bloqueadas {formatInt(data.capacity.blocked)} · En pasillo {formatInt(data.pasillo)}
      </p>
      {data.products.length === 0 ? (
        <p className="panel text-sm">
          Primero agrega un producto en el <Link className="font-semibold text-copper hover:underline" href="/productos">catálogo</Link>.
        </p>
      ) : (
        <ReceiveForm products={data.products} today={data.today} freeSlots={data.capacity.free} unavailable={data.unavailable} occupied={data.occupied} />
      )}
    </div>
  );
}
