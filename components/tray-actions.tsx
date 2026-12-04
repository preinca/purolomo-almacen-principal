"use client";

import { useActionState } from "react";
import Link from "next/link";
import { resolverSalida, type TrayState } from "@/app/actions";

export function TrayActions({ id, blocked }: { id: string; blocked: boolean }) {
  const [state, action, pending] = useActionState<TrayState, FormData>(resolverSalida, null);
  if (state && "saved" in state) {
    return (
      <p className="text-sm text-[#143d2c]">
        {state.message}{" "}
        {state.partialLabelId ? (
          <Link href={`/bandeja?etiqueta=${encodeURIComponent(state.partialLabelId)}`} prefetch={false} className="font-semibold text-copper hover:underline">
            Imprimir planilla
          </Link>
        ) : null}
      </p>
    );
  }
  return (
    <div className="grid gap-2">
      {blocked ? <p className="text-sm text-blocked">El saldo de esta paleta cambió. Aprobar ya no aplica. Rechazar descarta lo que todavía queda.</p> : null}
      {state && "error" in state ? (
        <p role="alert" className="text-sm text-blocked">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {blocked ? null : (
          <form action={action}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="aprobada" />
            <button className="btn" type="submit" disabled={pending}>
              {pending ? "Guardando…" : "Aprobar y dar salida"}
            </button>
          </form>
        )}
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value="rechazada" />
          <button className="btn-quiet" type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Rechazar y descartar"}
          </button>
        </form>
      </div>
    </div>
  );
}
