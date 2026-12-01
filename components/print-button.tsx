"use client";

export function PrintButton({ label = "Imprimir etiqueta" }: { label?: string }) {
  return (
    <button
      type="button"
      className="btn-quiet"
      onClick={() => {
        document.body.classList.remove("imprimir-una");
        document.querySelectorAll(".imprimir-esta").forEach((etiqueta) => etiqueta.classList.remove("imprimir-esta"));
        window.print();
      }}
    >
      {label}
    </button>
  );
}
