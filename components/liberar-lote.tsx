"use client";

import { liberarLote } from "@/app/actions";

export function LiberarLote({ lotId }: { lotId: string }) {
  return (
    <form
      action={liberarLote}
      onSubmit={(event) => {
        if (!window.confirm(`¿Seguro que quieres liberar el lote ${lotId}? Después se podrá despachar y mover.`)) event.preventDefault();
      }}
    >
      <input type="hidden" name="lotId" value={lotId} />
      <button className="btn" type="submit">
        Liberar
      </button>
    </form>
  );
}
