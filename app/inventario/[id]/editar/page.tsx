import Link from "next/link";
import { notFound } from "next/navigation";
import { ReceiveForm } from "@/components/receive-form";
import { borradorDeRecepcion } from "@/lib/recepcion-edicion";
import { getLotDetail, getReceptionContext } from "@/lib/store";
import { esPasillo } from "@/lib/warehouse";
import { exigirRango } from "@/lib/usuarios";

export default async function EditarRecepcionPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirRango(["administrador"]);
  const { id } = await params;
  const lotId = decodeURIComponent(id);
  const detail = await getLotDetail(lotId);
  if (!detail) notFound();
  const data = await getReceptionContext();
  const draft = borradorDeRecepcion(detail, data.suppliers);
  const numeros = numerosEdicion(detail.stocks);
  const propias = new Set(
    detail.stocks.filter((stock) => stock.shared !== true && !esPasillo(stock.locationId)).map((stock) => stock.locationId),
  );
  const salida = detail.movements.some((movement) => movement.type === "salida");
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <p className="text-sm">
        <Link href={`/inventario/${encodeURIComponent(detail.lot.id)}`} className="font-semibold text-copper hover:underline">
          Volver al lote
        </Link>
      </p>
      <header>
        <p className="font-mono text-sm text-stone-600">{detail.product.code}</p>
        <h1 className="text-2xl font-semibold">Editar recepción</h1>
        <p className="mt-1 font-mono text-lg">{detail.lot.id}</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-700">
          Los campos traen lo que está cargado ahora. Al guardar se vuelven a armar las paletas y, al imprimir, las planillas salen con este cambio.
        </p>
      </header>
      {draft && draft.supplierId === "" ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          El proveedor de esta recepción no está en el catálogo. Elige uno de la lista antes de guardar.
        </p>
      ) : null}
      {salida || !draft ? (
        <p className="panel text-sm leading-6">
          {salida
            ? "Esta recepción ya tiene salidas. No se puede modificar el arreglo ni las planillas."
            : "Esta recepción ya no tiene paletas para editar."}
        </p>
      ) : (
        <ReceiveForm
          products={data.products}
          suppliers={data.suppliers}
          today={data.today}
          freeSlots={data.capacity.free + propias.size}
          unavailable={data.unavailable.filter((slot) => !propias.has(slot))}
          occupied={data.occupied.filter((slot) => !propias.has(slot))}
          edition={{ lotId: detail.lot.id, draft }}
          numeroInicial={numeros.inicial}
          paletasReservadas={numeros.reservadas}
          siguienteLibre={data.siguientePaleta}
        />
      )}
    </div>
  );
}

function numerosEdicion(stocks: { pallet: number | null; shared?: boolean }[]) {
  const paletas = stocks
    .filter((stock) => stock.pallet != null && stock.shared !== true)
    .map((stock) => stock.pallet as number)
    .sort((a, b) => a - b);
  const contiguas = paletas.length > 0 && paletas.every((numero, index) => numero === paletas[0] + index);
  if (!contiguas) return { inicial: 1, reservadas: 0 };
  return { inicial: paletas[0], reservadas: paletas.length };
}