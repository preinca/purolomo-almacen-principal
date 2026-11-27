"use client";

export function PrintButton({ label = "Imprimir etiqueta" }: { label?: string }) {
  return (
    <button type="button" className="btn-quiet" onClick={() => window.print()}>
      {label}
    </button>
  );
}
