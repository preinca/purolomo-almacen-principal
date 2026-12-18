import Link from "next/link";
import type { FiltroHistorial } from "@/lib/historial-filtro";
import { filtroActivo } from "@/lib/historial-filtro";

export function FiltroHistorial({ action, filtro }: { action: string; filtro: FiltroHistorial }) {
  const activo = filtroActivo(filtro);
  return (
    <form action={action} className="panel grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-end">
      <label className="text-sm font-medium">
        Desde
        <input className="field mt-1" type="date" name="desde" defaultValue={filtro.desde} aria-label="Fecha desde" />
      </label>
      <label className="text-sm font-medium">
        Hasta
        <input className="field mt-1" type="date" name="hasta" defaultValue={filtro.hasta} aria-label="Fecha hasta" />
      </label>
      <label className="text-sm font-medium">
        Lote
        <input className="field mt-1 font-mono" name="lote" defaultValue={filtro.lote} placeholder="LT-2026-008" aria-label="Lote" autoComplete="off" />
      </label>
      <label className="text-sm font-medium">
        Producto
        <input className="field mt-1" name="producto" defaultValue={filtro.producto} placeholder="Código o nombre" aria-label="Producto" autoComplete="off" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="btn" type="submit">
          Buscar
        </button>
        {activo ? (
          <Link href={action} className="btn-quiet">
            Quitar filtro
          </Link>
        ) : null}
      </div>
    </form>
  );
}
