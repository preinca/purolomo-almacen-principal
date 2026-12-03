"use client";

import Link from "next/link";
import { formatDate, formatInt, formatQty, formatLocation } from "@/lib/format";
import { enlacePlanilla } from "@/lib/planilla-enlace";
import type { Measure } from "@/lib/types";

export type EtiquetaVista = {
  id: string;
  lotId: string;
  locationId: string;
  productCode: string;
  productName: string;
  unit: string;
  units: number;
  weightPerUnit: number;
  weight: number;
  pallet: number | null;
  palletCount: number | null;
  receivedAt: string;
  expiresAt: string;
  documentRef: string;
  allergen?: boolean;
  shared?: boolean;
  measure?: Measure;
  qr: string;
};

export function LabelCard({ label }: { label: EtiquetaVista }) {
  const paleta = label.shared
    ? "Sobrante"
    : label.pallet != null && (label.palletCount ?? 1) > 1
      ? `${label.pallet} de ${label.palletCount}`
      : label.pallet != null
        ? String(label.pallet)
        : "—";
  const meters = label.measure === "m";
  const archivo = `qr-${label.lotId}${label.pallet != null ? `-p${String(label.pallet).padStart(2, "0")}` : ""}.png`;
  const paletaCorta = label.shared ? "SOBRANTE" : label.pallet != null ? `P${String(label.pallet).padStart(2, "0")}` : "";
  return (
    <>
      <article className="solo-impresion print-label" data-etiqueta={label.id}>
        <img
          src={label.qr}
          alt={`Código QR del lote ${label.lotId} en ${label.locationId}`}
          width={240}
          height={240}
          className="mx-auto h-[24mm] w-[24mm]"
        />
        <p className="mt-0.5 truncate text-center font-mono text-[8pt] font-bold leading-none">{label.lotId}</p>
        <p className="truncate text-center font-mono text-[8pt] font-semibold leading-tight">
          {paletaCorta ? `${paletaCorta} · ` : ""}
          {label.locationId}
        </p>
        <p className="truncate text-center text-[7pt] leading-tight">
          {label.allergen ? <span className="font-bold text-[#9f0a14]">ALÉRGENO · </span> : null}
          {label.productName}
        </p>
        <p className="truncate text-center text-[7pt] leading-tight">Vence {formatDate(label.expiresAt)}</p>
      </article>
      <article className="solo-pantalla break-inside-avoid rounded-xl border border-line bg-white p-4 text-[#071422]">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
        <div>
          <img src="/logo-purolomo.png" alt="Purolomo" className="mb-1 h-7 w-auto object-contain" />
          <p className="text-xs font-semibold text-[#e30613]">Almacén principal</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="whitespace-nowrap font-mono text-lg font-bold">
            <Link className="hover:underline" href={`/inventario/${label.lotId}`}>
              {label.lotId}
            </Link>
          </p>
          {label.shared ? <p className="font-mono text-xs font-semibold">Sobrante · comparte casillero</p> : label.pallet != null ? <p className="font-mono text-xs font-semibold">Paleta {paleta}</p> : null}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 sm:grid-cols-[12rem_1fr]">
        <img
          src={label.qr}
          alt={`Código QR del lote ${label.lotId} en ${label.locationId}`}
          width={192}
          height={192}
          className="h-auto w-full max-w-48 rounded-md bg-white"
        />
        <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-[11px] min-[420px]:grid-cols-2">
          <Dato etiqueta="Recepción" valor={formatDate(label.receivedAt)} />
          <Dato etiqueta="Vencimiento" valor={formatDate(label.expiresAt)} />
          <Dato etiqueta="Producto" valor={label.allergen ? `${label.productName} · Alérgeno` : label.productName} />
          <Dato etiqueta="Código" valor={label.productCode} />
          <Dato etiqueta="Ubicación" valor={label.locationId} />
          <Dato etiqueta="Casillero" valor={formatLocation(label.locationId)} />
          <Dato etiqueta="Paleta" valor={paleta} />
          <Dato etiqueta="Unidades" valor={`${formatInt(label.units)} ${label.unit}`} />
          <Dato etiqueta={meters ? `Mts por ${label.unit}` : "Kg por unidad"} valor={formatQty(label.weightPerUnit, meters ? "m" : "kg")} />
          <Dato etiqueta={meters ? "Metros" : "Peso"} valor={formatQty(label.weight, meters ? "m" : "kg")} />
          <Dato etiqueta="Documento" valor={label.documentRef || "—"} />
        </dl>
      </div>
      <div className="no-print mt-3 flex flex-wrap gap-2">
        <a href={label.qr} download={archivo} className="btn-quiet h-8 px-2.5 text-sm">
          Descargar QR
        </a>
        <a href={enlacePlanilla(label.lotId, label)} className="btn-quiet h-8 px-2.5 text-sm">
          Planilla 22-LIF-018
        </a>
        <button type="button" className="btn-quiet h-8 px-2.5 text-sm" onClick={() => imprimirEtiqueta(label.id)}>
          Imprimir etiqueta
        </button>
      </div>
    </article>
    </>
  );
}

function imprimirEtiqueta(id: string) {
  document.body.classList.add("imprimir-una");
  document.querySelectorAll<HTMLElement>(".print-label").forEach((etiqueta) => {
    etiqueta.classList.toggle("imprimir-esta", etiqueta.dataset.etiqueta === id);
  });
  const limpiar = () => {
    document.body.classList.remove("imprimir-una");
    document.querySelectorAll(".imprimir-esta").forEach((etiqueta) => etiqueta.classList.remove("imprimir-esta"));
    window.removeEventListener("afterprint", limpiar);
  };
  window.addEventListener("afterprint", limpiar);
  window.print();
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[9px] tracking-wide text-neutral-500 uppercase">{etiqueta}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  );
}
