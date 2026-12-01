import Link from "next/link";
import { dispatchStock } from "@/app/actions";
import { Banner } from "@/components/banner";
import { ExitScanner } from "@/components/exit-scanner";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { expiryPhrase, formatDate, formatInt, formatKg, formatLocation } from "@/lib/format";
import { getDispatch } from "@/lib/store";

export default async function SalidasPage({ searchParams }: { searchParams: Promise<{ producto?: string; ok?: string; error?: string }> }) {
  const params = await searchParams;
  const data = await getDispatch(params.producto ?? null);
  const active = data.rows.filter((row) => !row.expired);
  const expired = data.rows.filter((row) => row.expired);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title="Salidas"
        lede="Escanea el QR del lote para identificar la ubicación. Si retiras todo el saldo, ese espacio queda libre. El orden FEFO sigue disponible para confirmar la salida a mano."
      />
      <Banner code={params.ok} error={params.error} />
      <ExitScanner />
      <form className="panel flex flex-wrap items-end gap-3" action="/salidas">
        <label className="min-w-64 flex-1 text-sm font-medium">
          Materia prima
          <select className="field" name="producto" defaultValue={data.product?.id ?? ""}>
            <option value="">Elegir producto</option>
            {data.products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.code} · {product.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit">
          Ver orden FEFO
        </button>
      </form>
      {data.product ? (
        <>
          <section className="overflow-x-auto rounded-xl border border-line bg-card">
            <table className="sheet min-w-[860px]">
              <thead>
                <tr>
                  <th>Prioridad</th>
                  <th>Lote</th>
                  <th>Ubicación</th>
                  <th>Saldo</th>
                  <th>Vencimiento</th>
                  <th>Confirmar salida</th>
                </tr>
              </thead>
              <tbody>
                {active.length === 0 ? (
                  <tr>
                    <td colSpan={6}>No hay saldo vigente para despachar.</td>
                  </tr>
                ) : (
                  active.map((row) => (
                    <tr key={row.stockId} className={row.priority === 1 ? "bg-orange-50" : undefined}>
                      <td>{row.priority === 1 ? "Primero" : `${row.priority}°`}</td>
                      <td>
                        <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${row.lotId}`}>
                          {row.lotId}
                        </Link>
                      </td>
                      <td>
                        <span className="font-mono">{row.locationId}</span>
                        <span className="mt-1 block text-xs text-stone-600">{formatLocation(row.locationId)}</span>
                      </td>
                      <td className="tabular-nums">
                        {formatInt(row.units)} {data.product?.unit}
                        <span className="mt-1 block text-xs text-stone-600">{formatKg(row.weight)}</span>
                      </td>
                      <td>
                        {formatDate(row.expiresAt)}
                        <span className="mt-1 block text-xs text-stone-600">{expiryPhrase(row.expiresAt)}</span>
                      </td>
                      <td>
                        <form action={dispatchStock} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="productId" value={data.product?.id} />
                          <input type="hidden" name="stockId" value={row.stockId} />
                          <input className="field mt-0 w-20" name="units" type="number" min={1} max={row.units} step={1} required aria-label={`Unidades de ${row.lotId}`} placeholder="Cant." />
                          <input className="field mt-0 w-44 font-mono" name="qr" required aria-label={`QR de ${row.lotId}`} placeholder={`${row.lotId}|${row.locationId}`} />
                          <button className="btn" type="submit">
                            Registrar
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
          {expired.length > 0 ? (
            <section className="overflow-x-auto rounded-xl border border-line bg-card">
              <h2 className="px-4 pt-4 font-semibold">Fuera de despacho</h2>
              <table className="sheet min-w-[640px]">
                <thead>
                  <tr>
                    <th>Lote</th>
                    <th>Ubicación</th>
                    <th>Saldo</th>
                    <th>Vencimiento</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {expired.map((row) => (
                    <tr key={row.stockId}>
                      <td className="font-mono">{row.lotId}</td>
                      <td className="font-mono">{row.locationId}</td>
                      <td>{formatInt(row.units)}</td>
                      <td>{formatDate(row.expiresAt)}</td>
                      <td>
                        <StatusPill status="vencido" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-stone-700">Elige una materia prima para ver qué lote debe salir primero.</p>
      )}
    </div>
  );
}
