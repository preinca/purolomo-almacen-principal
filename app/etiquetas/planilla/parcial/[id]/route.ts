import { planillaDeRecepcion, type PlanillaPaleta } from "@/lib/planilla";
import { htmlDePlanilla } from "@/lib/planilla-html";
import { partialQrPayload } from "@/lib/qr";
import { getPartialLabel } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await exigirSesion();
  const { id } = await context.params;
  const label = await getPartialLabel(decodeURIComponent(id));
  if (!label) return new Response("No hay planilla para esa salida parcial.", { status: 404 });
  const paleta: PlanillaPaleta = {
    lotId: label.lotId,
    locationId: label.locationId,
    pallet: label.pallet,
    productCode: label.productCode,
    productName: label.productName,
    allergen: label.allergen,
    units: label.units,
    weightPerUnit: label.weightPerUnit,
    receivedAt: label.receivedAt,
    expiresAt: label.expiresAt,
    documentRef: label.documentRef,
    proveedor: label.documentRef,
    measure: label.measure,
    qr: partialQrPayload(label),
  };
  const archivo = await planillaDeRecepcion([paleta]);
  return new Response(htmlDePlanilla(archivo), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
