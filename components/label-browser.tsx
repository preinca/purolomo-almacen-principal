"use client";

import { useMemo, useState } from "react";
import { ImprimirPlanillas } from "@/components/imprimir-planillas";
import { LabelCard, type EtiquetaVista } from "@/components/label-card";

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function LabelBrowser({ labels }: { labels: EtiquetaVista[] }) {
  const [texto, setTexto] = useState("");
  const consulta = fold(texto.trim());
  const visibles = useMemo(() => {
    if (!consulta) return labels;
    return labels.filter((label) =>
      fold(
        [
          label.lotId,
          label.productCode,
          label.productName,
          label.locationId,
          label.documentRef,
          label.pallet != null ? String(label.pallet) : "",
        ].join(" "),
      ).includes(consulta),
    );
  }, [consulta, labels]);

  if (labels.length === 0) {
    return <p className="rounded-xl border border-dashed border-line bg-white px-4 py-8 text-center text-sm text-stone-600">Todavía no hay etiquetas. Se crean al registrar una recepción.</p>;
  }

  return (
    <div className="grid gap-6">
      <div className="no-print flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium">
          Lote, producto o ubicación
          <input
            value={texto}
            placeholder="Escribe el lote, aunque sea una parte"
            onChange={(event) => setTexto(event.target.value)}
            className="field mt-0 h-11 text-base font-normal"
          />
        </label>
        <ImprimirPlanillas labels={visibles} />
      </div>
      {visibles.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-8 text-center text-sm text-stone-600">Ninguna etiqueta coincide con esa búsqueda.</p>
      ) : (
        <div className="print-sheet grid gap-4 xl:grid-cols-2">
          {visibles.map((label) => (
            <LabelCard key={label.id} label={label} />
          ))}
        </div>
      )}
    </div>
  );
}
