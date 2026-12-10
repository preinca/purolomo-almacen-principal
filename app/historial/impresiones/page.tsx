import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatWhen } from "@/lib/format";
import { listarImpresiones } from "@/lib/store";

export default async function ImpresionesPage() {
  const rows = await listarImpresiones();
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title="Historial de impresiones" lede="Planillas enviadas a la impresora, de la más reciente a la más antigua. La vista previa no se anota." />
      {rows.length === 0 ? (
        <p className="text-sm text-stone-700">Todavía no hay impresiones.</p>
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
