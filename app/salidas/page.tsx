import QRCode from "qrcode";
import { Banner } from "@/components/banner";
import { DestinationPicker } from "@/components/destination-picker";
import { DispatchPicker } from "@/components/dispatch-picker";
import { ExitScanner } from "@/components/exit-scanner";
import { SalidaFefo } from "@/components/salida-fefo";
import { AllergenMark } from "@/components/allergen-mark";
import { PageHeader } from "@/components/page-header";
import { PartialLabelCard } from "@/components/partial-label-card";
import { StatusPill } from "@/components/status-pill";
import { puedeSalida } from "@/lib/acceso";
import { esDestino } from "@/lib/destinos";
import { formatDate, formatLocation, formatPiezas } from "@/lib/format";
import { partialQrPayload } from "@/lib/qr";
import { getDispatch, getPartialLabel } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export default async function SalidasPage({ searchParams }: { searchParams: Promise<{ producto?: string; destino?: string; ok?: string; error?: string; etiqueta?: string }> }) {
  const sesion = await exigirSesion();
  const opera = puedeSalida(sesion.rango);
  const params = await searchParams;
  const destino = params.destino && esDestino(params.destino) ? params.destino : null;
  const parcial = params.etiqueta ? await getPartialLabel(params.etiqueta) : null;
  const parcialQr = parcial ? await QRCode.toDataURL(partialQrPayload(parcial), { margin: 1, width: 240, errorCorrectionLevel: "M" }) : null;
  const data = await getDispatch(destino && destino !== "descarte" ? (params.producto ?? null) : null);
  const busqueda = params.producto && destino && destino !== "descarte" ? await getDispatch(null) : data;
  const active = data.rows.filter((row) => !row.expired);
  const expired = data.rows.filter((row) => row.expired);
  const materialesFefo = new Map<string, { id: string; code: string; name: string }>();
  for (const row of busqueda.rows) {
    if (row.expired || materialesFefo.has(row.productId)) continue;
    materialesFefo.set(row.productId, { id: row.productId, code: row.productCode, name: row.productName });
  }
  if (data.product && !materialesFefo.has(data.product.id)) materialesFefo.set(data.product.id, { id: data.product.id, code: data.product.code, name: data.product.name });
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <PageHeader title="Salidas" lede="Elige el destino y escribe los kilos, metros o unidades que salen. El sistema muestra a cuántos sacos equivalen. Si sacas toda la paleta, el casillero queda libre." />
      <DestinationPicker selected={destino} producto={data.product?.id ?? null} />
      <Banner code={params.ok} error={params.error} />
      {parcial && parcialQr ? <PartialLabelCard label={{ ...parcial, qr: parcialQr }} /> : null}
      {destino === "descarte" ? (
        opera ? <ExitScanner destination="descarte" /> : <p className="panel text-sm text-stone-700">Puedes ver el descarte. Marcar la salida corresponde al almacenista.</p>
      ) : destino ? (
        <>
          <DispatchPicker products={[...materialesFefo.values()]} selected={data.product?.id ?? ""} destino={destino} />
          {opera ? <ExitScanner destination={destino} /> : <p className="text-sm text-stone-700">Puedes consultar las salidas. Marcarlas corresponde al almacenista, y Calidad las aprueba en la bandeja.</p>}
          <SalidaFefo
            destino={destino}
            opera={opera}
            titulo={data.product ? `${data.product.code} · ${data.product.name}` : "Materias primas en orden FEFO"}
            lista={active}
            casilleros={busqueda.rows}
          />
          {expired.length > 0 ? (
            <section className="grid gap-3">
              <h2 className="font-semibold">Fuera de despacho</h2>
              {expired.map((row) => (
                <article key={row.stockId} className="panel grid gap-1 text-sm">
                  <p className="font-semibold">
                    {row.productCode} · {row.productName}
                  </p>
                  {row.allergen ? <p className="mt-1"><AllergenMark /></p> : null}
                  <p className="font-mono">{row.lotId}</p>
                  <p>
                    <span className="font-mono font-semibold">{row.locationId}</span>
                    <span className="mt-1 block text-stone-600">{row.shared ? "Sobrante · comparte casillero. " : ""}{formatLocation(row.locationId)}</span>
                  </p>
                  <p className="tabular-nums">
                    {formatPiezas(row.units)} {row.unit} · vence {formatDate(row.expiresAt)}
                  </p>
                  <StatusPill status="vencido" />
                </article>
              ))}
            </section>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-stone-700">Elige Producción, Préstamo, Venta o Descarte para continuar.</p>
      )}
    </div>
  );
}
