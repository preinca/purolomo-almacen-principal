import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ReceiveForm } from "@/components/receive-form";
import { puedeRecepcion } from "@/lib/acceso";
import { formatInt } from "@/lib/format";
import { getReceptionContext } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function RecepcionPage() {
  const sesion = await exigirSesion();
  const data = await getReceptionContext();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader
        title="Recepción"
        lede="Pulsa Iniciar Recepción para registrar la materia prima o el material de empaque. El lote asignado queda en el inventario y en la planilla. Los lotes reales son opcionales y solo se ven en la ficha del lote."
      />
      <p className="text-sm text-stone-700">
        Libres {formatInt(data.capacity.free)} · Bloqueadas {formatInt(data.capacity.blocked)} · En pasillo {formatInt(data.pasillo)}
      </p>
      {data.products.length === 0 ? (
        <p className="panel text-sm">
          Primero agrega un producto en el <Link className="font-semibold text-copper hover:underline" href="/productos">catálogo</Link>.
        </p>
      ) : puedeRecepcion(sesion.rango) ? (
        <ReceiveForm products={data.products} suppliers={data.suppliers} today={data.today} freeSlots={data.capacity.free} unavailable={data.unavailable} occupied={data.occupied} numeroInicial={data.siguientePaleta} siguienteLibre={data.siguientePaleta} />
      ) : (
        <p className="panel text-sm text-stone-700">Puedes consultar la recepción. Registrar entradas corresponde al administrador.</p>
      )}
    </div>
  );
}
