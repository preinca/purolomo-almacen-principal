"use client";

import { useState } from "react";
import { registrarImpresion } from "@/app/actions";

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

function referenciaImpresion(href: string | undefined, pedidos: Pedido[] | undefined) {
  if (pedidos?.length) return { lotIds: pedidos.map((pedido) => pedido.lotId) };
  if (!href) return null;
  const parcial = href.match(/\/etiquetas\/planilla\/parcial\/([^/?#]+)/);
  if (parcial) return { parcialId: decodeURIComponent(parcial[1]) };
  const lote = href.match(/\/etiquetas\/planilla\/([^/?#]+)/);
  if (lote) return { lotIds: [decodeURIComponent(lote[1])] };
  return null;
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
    mostrarVistaPrevia(ventana, referenciaImpresion(href, pedidos));
    ventana.focus();
  } catch {
    ventana.document.open();
    ventana.document.write("<!DOCTYPE html><p style=\"font-family:Calibri,sans-serif\">No se pudo preparar la planilla.</p>");
    ventana.document.close();
  } finally {
    setPending(false);
  }
}

function mostrarVistaPrevia(ventana: Window, referencia: { lotIds?: string[]; parcialId?: string } | null) {
  const estilo = ventana.document.createElement("style");
  estilo.textContent = "@media screen{body{padding-bottom:64px}}@media print{#vista-previa{display:none !important}}#vista-previa{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 16px;background:#071422;color:#fff;font-family:Calibri,sans-serif;font-size:14px}#vista-previa p{margin:0}#vista-previa button{font:inherit;font-weight:700;border:0;border-radius:8px;background:#e30613;color:#fff;padding:8px 16px;cursor:pointer}#vista-previa button:disabled{opacity:.6;cursor:wait}";
  ventana.document.head.appendChild(estilo);
  const barra = ventana.document.createElement("div");
  barra.id = "vista-previa";
  const texto = ventana.document.createElement("p");
  texto.textContent = "Vista previa. Se anota en el historial al imprimir.";
  const boton = ventana.document.createElement("button");
  boton.type = "button";
  boton.textContent = "Imprimir";
  boton.onclick = () => {
    if (boton.disabled) return;
    if (!referencia) {
      ventana.alert("No se pudo identificar la planilla.");
      return;
    }
    boton.disabled = true;
    const anotar = () => {
      ventana.removeEventListener("afterprint", anotar);
      void registrarImpresion(referencia).then((resultado) => {
        if (!resultado.ok) ventana.alert(resultado.error);
        else ventana.opener?.location.reload();
        ventana.close();
      });
    };
    ventana.addEventListener("afterprint", anotar);
    ventana.print();
  };
  barra.append(texto, boton);
  ventana.document.body.appendChild(barra);
}

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
