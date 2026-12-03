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
            Ver etiqueta
          </Link>
        ) : null}
      </p>
    );
  }
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      {blocked ? <p className="text-sm text-blocked">El saldo de esta paleta cambió. Rechaza la solicitud para que la vuelvan a marcar.</p> : null}
      {state && "error" in state ? (
        <p role="alert" className="text-sm text-blocked">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {blocked ? null : (
          <button className="btn" name="decision" value="aprobada" type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Aprobar y dar salida"}
          </button>
        )}
        <button className="btn-quiet" name="decision" value="rechazada" type="submit" disabled={pending}>
          Rechazar
        </button>
      </div>
    </form>
  );
}
