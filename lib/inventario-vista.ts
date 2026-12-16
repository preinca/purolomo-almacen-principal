import type { LotRow, LotStatus, Measure } from "./types";

const PRIORIDAD: LotStatus[] = ["vencido", "por-vencer", "vigente", "agotado"];

export type ProductoInventario = {
  productId: string;
  productCode: string;
  productName: string;
  unit: string;
  measure: Measure;
  allergen: boolean;
  disponible: number;
  recibido: number;
  lotes: number;
  expiresAt: string | null;
  status: LotStatus;
};

function peorEstado(rows: LotRow[]): LotStatus {
  const estados = new Set(rows.map((row) => row.status));
  return PRIORIDAD.find((status) => estados.has(status)) ?? "agotado";
}

export function productosPorMedida(rows: LotRow[], measure: Measure): ProductoInventario[] {
  const grupos = new Map<string, LotRow[]>();
  for (const row of rows) {
    if ((row.measure ?? "kg") !== measure) continue;
    const lista = grupos.get(row.productId) ?? [];
    lista.push(row);
    grupos.set(row.productId, lista);
  }
  return [...grupos.entries()]
    .map(([productId, lotes]) => {
      const primero = lotes[0];
      const conSaldo = lotes.filter((row) => row.unitsAvailable > 0);
      const referencia = conSaldo.length > 0 ? conSaldo : lotes;
      const proximo = [...referencia].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0];
      return {
        productId,
        productCode: primero.productCode,
        productName: primero.productName,
        unit: primero.unit,
        measure,
        allergen: lotes.some((row) => row.allergen),
        disponible: lotes.reduce((sum, row) => sum + row.weightAvailable, 0),
        recibido: lotes.reduce((sum, row) => sum + row.unitsReceived * row.weightPerUnit, 0),
        lotes: lotes.length,
        expiresAt: conSaldo.length > 0 ? proximo.expiresAt : null,
        status: peorEstado(referencia),
      };
    })
    .sort((a, b) => b.disponible - a.disponible || a.productCode.localeCompare(b.productCode, "es"));
}
