import { CapacityPanel } from "@/components/capacity-panel";
import { MapBoard } from "@/components/map-board";
import { PageHeader } from "@/components/page-header";
import { RackOverview } from "@/components/rack-overview";
import { formatLocation, rackCode } from "@/lib/format";
import { getMap, listOcupacion } from "@/lib/store";
import { puedeReubicar } from "@/lib/acceso";
import { exigirSesion } from "@/lib/usuarios";

export default async function MapaPage({ searchParams }: { searchParams: Promise<{ rack?: string }> }) {
  const sesion = await exigirSesion();
  const mueve = puedeReubicar(sesion.rango);
  const params = await searchParams;
  const requested = Number(params.rack ?? "1");
  const data = await getMap(Number.isInteger(requested) ? requested : 1);
  const ocupacion = mueve ? await listOcupacion() : { occupied: [], blocked: [] };
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1280px] grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Mapa del almacén"
        lede="El rack 01 está a la derecha y el número aumenta hacia la izquierda, hasta el 16. El nivel D está arriba y el A queda en el piso. La profundidad sigue de 01 a 42."
      />
      <RackOverview racks={data.racks} active={data.rack} />
      <div className="grid gap-4 lg:grid-cols-2">
        <CapacityPanel title="Capacidad del almacén" capacity={data.capacity} totales={data.totales} note="Estas ubicaciones no cuentan el pasillo. El peso, los metros y las unidades sí incluyen lo que está ahí." />
        <CapacityPanel title={`Rack ${rackCode(data.rack)}`} capacity={data.rackCapacity} totales={data.rackTotales} />
      </div>
      <p className="text-sm text-stone-700">
        {data.suggestion ? `Primera ubicación libre del almacén: ${data.suggestion} · ${formatLocation(data.suggestion)}.` : "No quedan ubicaciones libres en los racks. La próxima recepción va al pasillo."}
      </p>
      <MapBoard
        levels={data.levels}
        canBlock={sesion.rango === "administrador"}
        canMove={mueve}
        unavailable={mueve ? ocupacion.blocked : []}
        occupied={mueve ? ocupacion.occupied : []}
      />
    </div>
  );
}
