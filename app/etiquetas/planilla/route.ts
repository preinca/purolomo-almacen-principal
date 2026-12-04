import { planillaDeRecepcion } from "@/lib/planilla";
import { htmlDePlanilla } from "@/lib/planilla-html";
import { filasDePlanilla } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function pedidosDe(valor: string) {
  let datos: unknown;
  try {
    datos = JSON.parse(valor);
  } catch {
    return [];
  }
  if (!Array.isArray(datos)) return [];
  return datos.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const fila = item as { lotId?: unknown; locationId?: unknown; pallet?: unknown; shared?: unknown };
    if (typeof fila.lotId !== "string" || typeof fila.locationId !== "string") return [];
    const pallet = fila.pallet == null || fila.pallet === "" ? null : Number(fila.pallet);
    if (pallet != null && !Number.isInteger(pallet)) return [];
    return [{ lotId: fila.lotId, locationId: fila.locationId, pallet, shared: fila.shared === true || pallet === 0 }];
  });
}

export async function POST(request: Request) {
  await exigirSesion();
  const form = await request.formData();
  const pedidos = pedidosDe(String(form.get("paletas") ?? ""));
  if (!pedidos.length) return new Response("No hay paletas para imprimir.", { status: 400 });
  if (pedidos.length > 150) return new Response("Son demasiadas planillas de una vez. Acota la búsqueda.", { status: 400 });
  const filas = await filasDePlanilla(pedidos);
  if (!filas.length) return new Response("No hay planilla para esas paletas.", { status: 404 });
  const archivo = await planillaDeRecepcion(filas);
  return new Response(htmlDePlanilla(archivo), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
