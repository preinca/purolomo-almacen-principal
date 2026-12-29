import Link from "next/link";
import { CapacityPanel } from "@/components/capacity-panel";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { RackOverview } from "@/components/rack-overview";
import { StatusPill } from "@/components/status-pill";
import { describeLocations, expiryPhrase, formatDate, formatInt, formatPiezas, formatQty, formatLocation, formatWhen, movementLabel } from "@/lib/format";
import { getDashboard } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function HomePage() {
  const sesion = await exigirSesion();
  const data = await getDashboard();
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <PageHeader
        title="Resumen del almacén"
        lede="Capacidad de los racks, lotes retenidos, vencimientos y materia prima esperando en el pasillo."
      />
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Alert href="/vencimientos" value={data.alerts.expired} label="Lotes vencidos" />
        <Alert href="/vencimientos" value={data.alerts.soon} label="Por vencer en 30 días" />
        <Alert href="/inventario?q=PASILLO" value={data.alerts.pasillo} label="Lotes en pasillo" />
        {sesion.rango === "administrador" ? (
          <Alert href="/retenidos" value={data.alerts.retenidos} label="Lotes retenidos" />
        ) : (
          <div className="panel min-w-0 p-3 sm:p-5">
            <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{formatInt(data.alerts.retenidos)}</p>
            <p className="mt-1 text-xs leading-4 text-stone-700 sm:text-sm">Lotes retenidos</p>
          </div>
        )}
      </div>
      {data.alerts.pendingExits > 0 ? (
        <Link href="/bandeja" prefetch={false} className="rounded-md border border-[#1f6b4a] bg-[#eef6f1] px-3 py-2 text-sm text-[#143d2c]">
          {formatInt(data.alerts.pendingExits)} {data.alerts.pendingExits === 1 ? "salida espera" : "salidas esperan"} la aprobación de Calidad.
        </Link>
      ) : null}
      <CapacityPanel
        title="Capacidad del almacén"
        capacity={data.capacity}
        totales={data.totales}
        note="Estas ubicaciones no cuentan el pasillo. El peso, los metros y las unidades sí incluyen lo que está ahí."
      />
      <section className="panel">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Mapa de racks</h2>
          <Link href="/mapa" prefetch={false} className="text-sm font-semibold text-copper hover:underline">
            Abrir mapa
          </Link>
        </div>
        <RackOverview racks={data.racks} />
        <p className="mt-3 text-xs text-stone-500">El rack 01 está a la derecha y la numeración aumenta hacia la izquierda. El centro está en pares. Cada barra muestra libre, ocupado y bloqueado.</p>
      </section>
      <section className="panel">
        <h2 className="text-lg font-semibold">Pasillo temporal</h2>
        {data.pasillo.length === 0 ? (
          <p className="mt-2 text-sm text-stone-700">No hay materia prima en el pasillo.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {data.pasillo.map((item) => (
              <li key={item.stockId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/inventario/${item.lotId}`} className="font-mono font-semibold text-copper hover:underline">
                    {item.lotId}
                  </Link>
                  <p className="break-words">
                    {item.productCode} · {item.productName}
                    {item.allergen ? <span className="ml-2 align-middle"><AllergenMark /></span> : null}
                  </p>
                  <p className="text-stone-600">
                    {formatLocation(item.locationId)} · {formatPiezas(item.units)} {item.unit} · {formatQty(item.weight, item.measure)} · {expiryPhrase(item.expiresAt)}
                  </p>
                </div>
                {item.retenido ? (
                  <span className="shrink-0 text-sm font-semibold text-stone-600">Retenido</span>
                ) : (
                  <Link href={`/inventario/${item.lotId}`} className="btn-quiet shrink-0">
                    Reubicar
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel">
          <h2 className="text-lg font-semibold">Atención de vencimientos</h2>
          {data.watch.length === 0 ? (
            <p className="mt-2 text-sm text-stone-700">No hay lotes vencidos ni por vencer.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {data.watch.map((row) => {
                const lugar = describeLocations(row.locations);
                return (
                  <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <Link href={`/inventario/${row.id}`} className="font-mono font-semibold text-copper hover:underline">
                        {row.id}
                      </Link>
                      <p className="break-words">
                        {row.productName} · {formatDate(row.expiresAt)} · {expiryPhrase(row.expiresAt)}
                        {row.allergen ? <span className="ml-2 align-middle"><AllergenMark /></span> : null}
                      </p>
                      {lugar.lines.map((line) => (
                        <p key={line} className="break-words text-stone-600">
                          {line}
                        </p>
                      ))}
                    </div>
                    <StatusPill status={row.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2 className="text-lg font-semibold">Últimos movimientos</h2>
          <ul className="mt-3 divide-y divide-line">
            {data.movements.map((movement) => (
              <li key={movement.id} className="min-w-0 py-3 text-sm">
                <p className="break-words font-medium">
                  {movementLabel(movement.type)}
                  {movement.productCode ? ` · ${movement.productCode}` : ""}
                  {movement.lotId ? ` · ${movement.lotId}` : ""}
                </p>
                {movement.locationId ? (
                  <p className="break-words text-stone-600">
                    {formatLocation(movement.locationId)}
                    {movement.units > 0 && movement.type !== "bloqueo" && movement.type !== "desbloqueo" ? ` · ${formatPiezas(movement.units)} · ${formatQty(movement.weight, movement.measure)}` : ""}
                  </p>
                ) : null}
                <p className="break-words text-xs text-stone-500">
                  {formatWhen(movement.createdAt)}
                  {movement.note ? ` · ${movement.note}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Alert({ href, value, label }: { href: string; value: number; label: string }) {
  return (
    <Link href={href} prefetch={false} className="panel block min-w-0 p-3 hover:border-copper sm:p-5">
      <p className="text-2xl font-semibold tabular-nums sm:text-3xl">{formatInt(value)}</p>
      <p className="mt-1 text-xs leading-4 text-stone-700 sm:text-sm">{label}</p>
    </Link>
  );
}
