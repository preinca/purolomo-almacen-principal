"use client";

export function PrintButton({ label = "Imprimir etiqueta", modo = "etiquetas", className = "" }: { label?: string; modo?: "etiquetas" | "lista"; className?: string }) {
  return (
    <button
      type="button"
      className={className ? `btn-quiet ${className}` : "btn-quiet"}
      onClick={() => {
        document.body.classList.remove("imprimir-una", "imprimir-lista");
        document.querySelectorAll(".imprimir-esta").forEach((etiqueta) => etiqueta.classList.remove("imprimir-esta"));
        if (modo === "lista") {
          document.body.classList.add("imprimir-lista");
          const limpiar = () => {
            document.body.classList.remove("imprimir-lista");
            window.removeEventListener("afterprint", limpiar);
          };
          window.addEventListener("afterprint", limpiar);
        }
        window.print();
      }}
    >
      {label}
    </button>
  );
}
