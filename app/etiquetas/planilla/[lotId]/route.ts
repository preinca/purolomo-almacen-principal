import { planillaDeRecepcion, type PlanillaPaleta } from "@/lib/planilla";
import { datosParaPlanilla } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

type Fila = { locationId: string; pallet: number | null; shared: boolean; units: number; weightPerUnit: number };

function coincide(fila: Fila, ubicacion: string | null, paleta: string | null) {
  if (!ubicacion) return true;
  if (fila.locationId !== ubicacion) return false;
  if (paleta == null) return true;
  if (paleta === "0") return fila.shared || fila.pallet === 0;
  return fila.pallet === Number(paleta) && !fila.shared;
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ lotId: string }> }) {
  await exigirSesion();
  const { lotId } = await context.params;
  const datos = await datosParaPlanilla(decodeURIComponent(lotId));
  if (!datos) return new Response("No hay planilla para esa recepción.", { status: 404 });
  const url = new URL(request.url);
  const ubicacion = url.searchParams.get("ubicacion");
  const paleta = url.searchParams.get("paleta");
  const enStock = datos.stocks.filter((fila) => coincide(fila, ubicacion, paleta));
  const filas = enStock.length ? enStock : datos.labels.filter((fila) => coincide(fila, ubicacion, paleta));
  if (!filas.length) return new Response("No hay planilla para esa paleta.", { status: 404 });
  const paletas: PlanillaPaleta[] = [...filas]
    .sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0) || a.locationId.localeCompare(b.locationId))
    .map((fila) => ({
      lotId: datos.lotId,
      locationId: fila.locationId,
      pallet: fila.pallet,
      shared: fila.shared,
      productCode: datos.productCode,
      productName: datos.productName,
      allergen: datos.allergen,
      units: fila.units,
      weightPerUnit: fila.weightPerUnit,
      receivedAt: datos.receivedAt,
      expiresAt: datos.expiresAt,
      documentRef: datos.documentRef,
      measure: datos.measure,
    }));
  const archivo = await planillaDeRecepcion(paletas);
  const nombre = `22-LIF-018 ${datos.lotId}.xlsx`;
  return new Response(Buffer.from(archivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
