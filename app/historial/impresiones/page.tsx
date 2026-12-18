import Link from "next/link";
import { FiltroHistorial } from "@/components/filtro-historial";
import { PageHeader } from "@/components/page-header";
import { formatWhen } from "@/lib/format";
import { coincideHistorial, filtroActivo, leerFiltroHistorial } from "@/lib/historial-filtro";
import { listarImpresiones } from "@/lib/store";

export default async function ImpresionesPage({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; lote?: string; producto?: string }>;
}) {
  const filtro = leerFiltroHistorial(await searchParams);
  const todos = await listarImpresiones();
  const rows = todos.filter((row) => coincideHistorial(row, filtro));
  const activo = filtroActivo(filtro);
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title="Historial de impresiones" lede="Planillas enviadas a la impresora, de la más reciente a la más antigua. Filtra por fecha, lote o producto. La vista previa no se anota." />
      {todos.length > 0 || activo ? <FiltroHistorial action="/historial/impresiones" filtro={filtro} /> : null}
      {activo && todos.length > 0 ? (
        <p className="text-sm text-stone-600">
          Se muestran {rows.length} de {todos.length}.
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-sm text-stone-700">{activo ? "Ninguna impresión coincide con el filtro." : "Todavía no hay impresiones."}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-card">
          <table className="sheet min-w-[720px]">
            <thead>
              <tr>
                <th>Fecha y hora</th>
                <th>Código</th>
                <th>Nombre</th>
                <th>Lote</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap">{formatWhen(row.createdAt)}</td>
                  <td className="font-mono">{row.productCode}</td>
                  <td>{row.productName}</td>
                  <td>
                    <Link className="font-mono font-semibold text-copper hover:underline" href={`/inventario/${encodeURIComponent(row.lotId)}`}>
                      {row.lotId}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
