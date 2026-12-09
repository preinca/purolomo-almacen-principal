import { formatDate, formatInt, formatLocation } from "@/lib/format";
import { parsePasillo } from "@/lib/warehouse";

type Fila = {
  pallet: number | null;
  locationId: string;
  shared?: boolean;
};

const NIVEL: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };

function recorrido(id: string) {
  const pasillo = parsePasillo(id);
  if (pasillo != null) return [17, pasillo, 0];
  const match = /^(\d{2})([ABCD])(\d{2})$/.exec(id);
  if (!match) return [18, 0, 0];
  return [Number(match[1]), NIVEL[match[2]] ?? 9, Number(match[3])];
}

function comparar(a: string, b: string) {
  const left = recorrido(a);
  const right = recorrido(b);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

export function PlacementList({
  productName,
  allergen,
  lotId,
  receivedAt,
  documentRef,
  rows,
}: {
  productName: string;
  allergen: boolean;
  lotId: string;
  receivedAt: string;
  documentRef: string;
  rows: Fila[];
}) {
  const ordenadas = [...rows].sort((a, b) => comparar(a.locationId, b.locationId) || (a.pallet ?? 0) - (b.pallet ?? 0));
  const materia = allergen ? `${productName} · Alérgeno` : productName;
  return (
    <section className="lista-ubicacion panel">
      <h2 className="text-lg font-semibold">Lista para colocar las paletas</h2>
      <p className="mt-1 max-w-2xl text-sm text-[#1a1a1a]">
        {ordenadas.filter((fila) => !fila.shared).length === 1 ? "1 paleta" : `${formatInt(ordenadas.filter((fila) => !fila.shared).length)} paletas`} de {materia}. El orden sigue el recorrido del almacén, desde el rack 01. Marca cada una al dejarla en su casillero.
        {ordenadas.some((fila) => fila.shared) ? " El sobrante comparte casillero con una paleta y no cuenta como paleta propia." : ""}
      </p>
      <p className="mt-2 text-sm text-[#1a1a1a]">
        Lote <span className="font-mono font-semibold">{lotId}</span>
        {" · "}
        Recibida el {formatDate(receivedAt)}
        {documentRef ? ` · Proveedor ${documentRef}` : ""}
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="sheet min-w-[36rem]">
          <thead>
            <tr>
              <th className="w-16">Hecho</th>
              <th className="w-24">Paleta</th>
              <th>Materia prima</th>
              <th>Ubicación</th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((fila) => (
              <tr key={`${fila.pallet ?? "s"}-${fila.locationId}`}>
                <td>
                  <span className="inline-block h-4 w-4 rounded-sm border-2 border-[#071422]" aria-hidden="true" />
                  <span className="sr-only">Casilla para marcar</span>
                </td>
                <td className="font-mono text-base font-semibold tabular-nums">{fila.shared ? "Sobrante" : fila.pallet == null ? "—" : String(fila.pallet).padStart(2, "0")}</td>
                <td>{materia}</td>
                <td>
                  <p className="font-mono text-base font-semibold">{fila.locationId}</p>
                  <p className="text-xs text-[#3a3a3a]">{formatLocation(fila.locationId)}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
