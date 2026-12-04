"use client";

import { useState } from "react";

type Pedido = { lotId: string; locationId: string; pallet: number | null; shared?: boolean };

export function BotonPlanilla({
  href,
  pedidos,
  className,
  children,
}: {
  href?: string;
  pedidos?: Pedido[];
  className?: string;
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  return (
    <button type="button" className={className} disabled={pending || (pedidos != null && pedidos.length === 0)} onClick={() => void imprimir(href, pedidos, setPending)}>
      {pending ? "Preparando…" : children}
    </button>
  );
}

async function imprimir(href: string | undefined, pedidos: Pedido[] | undefined, setPending: (value: boolean) => void) {
  const ventana = window.open("", "_blank");
  if (!ventana) {
    window.alert("El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes de este sitio y vuelve a intentarlo.");
    return;
  }
  ventana.document.write("<!DOCTYPE html><title>Planilla</title><p style=\"font-family:Calibri,sans-serif\">Preparando la planilla…</p>");
  ventana.document.close();
  setPending(true);
  try {
    const datos = new FormData();
    if (pedidos) datos.set("paletas", JSON.stringify(pedidos));
    const respuesta = await fetch(href ?? "/etiquetas/planilla", pedidos ? { method: "POST", body: datos } : undefined);
    const texto = await respuesta.text();
    if (!respuesta.ok || !texto.includes("<html")) {
      ventana.document.open();
      ventana.document.write(`<!DOCTYPE html><p style="font-family:Calibri,sans-serif">${esc(texto || "No se pudo preparar la planilla.")}</p>`);
      ventana.document.close();
      return;
    }
    ventana.document.open();
    ventana.document.write(texto);
    ventana.document.close();
    const imagenes = [...ventana.document.images];
    await Promise.all(
      imagenes.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) resolve();
            else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          }),
      ),
    );
    ventana.focus();
    ventana.print();
    ventana.addEventListener("afterprint", () => ventana.close());
  } catch {
    ventana.document.open();
    ventana.document.write("<!DOCTYPE html><p style=\"font-family:Calibri,sans-serif\">No se pudo preparar la planilla.</p>");
    ventana.document.close();
  } finally {
    setPending(false);
  }
}

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
