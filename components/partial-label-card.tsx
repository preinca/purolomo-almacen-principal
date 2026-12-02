"use client";

import Link from "next/link";
import { destinoLabel } from "@/lib/destinos";
import { formatDate, formatInt, formatQty, formatLocation, formatWhen } from "@/lib/format";
import type { ExitDestination, Measure } from "@/lib/types";

export type EtiquetaParcial = {
  id: string;
  lotId: string;
  locationId: string;
  pallet: number | null;
  units: number;
  weightPerUnit: number;
  weight: number;
  destination: ExitDestination;
  createdAt: string;
  productCode: string;
  productName: string;
  allergen?: boolean;
  unit: string;
  measure?: Measure;
  expiresAt: string;
  qr: string;
};

export function PartialLabelCard({ label }: { label: EtiquetaParcial }) {
  const meters = label.measure === "m";
  const paleta = label.pallet != null && label.pallet > 0 ? String(label.pallet).padStart(2, "0") : "";
  return (
    <>
      <article className="solo-impresion print-label print-parcial" data-etiqueta={label.id}>
        <img src={label.qr} alt={`QR de la salida parcial ${label.id}`} width={240} height={240} className="mx-auto h-[22mm] w-[22mm]" />
        <p className="mt-0.5 text-center text-[8pt] font-bold leading-none">Salida parcial</p>
        <p className="truncate text-center font-mono text-[8pt] font-semibold leading-tight">{label.lotId}</p>
        <p className="truncate text-center font-mono text-[7pt] leading-tight">
          {paleta ? `P${paleta} · ` : ""}
          {label.locationId}
        </p>
        <p className="truncate text-center text-[7pt] leading-tight">
          {formatInt(label.units)} {meters ? label.unit : "sacos"} · {formatQty(label.weightPerUnit, meters ? "m" : "kg")} c/u
        </p>
        <p className="truncate text-center text-[7pt] font-semibold leading-tight">Total {formatQty(label.weight, meters ? "m" : "kg")}</p>
        {label.allergen ? <p className="truncate text-center text-[7pt] font-bold leading-tight text-[#9f0a14]">ALÉRGENO</p> : null}
      </article>
      <article className="solo-pantalla break-inside-avoid rounded-xl border border-line bg-white p-4 text-[#071422]">
        <div className="flex items-start justify-between gap-3 border-b border-line pb-2">
          <div>
            <img src="/logo-purolomo.png" alt="Purolomo" className="mb-1 h-7 w-auto object-contain" />
            <p className="text-xs font-semibold text-[#e30613]">Salida parcial</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-mono text-lg font-bold">
              <Link className="hover:underline" href={`/inventario/${label.lotId}`}>
                {label.lotId}
              </Link>
            </p>
            <p className="font-mono text-xs font-semibold">{label.id}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 items-start gap-3 sm:grid-cols-[12rem_1fr]">
          <img src={label.qr} alt={`QR de la salida parcial ${label.id}`} width={192} height={192} className="h-auto w-full max-w-48 rounded-md bg-white" />
          <dl className="grid grid-cols-1 gap-x-3 gap-y-1 text-[11px] min-[420px]:grid-cols-2">
            <Dato etiqueta="Origen" valor={paleta ? `Paleta ${paleta} · ${label.locationId}` : label.locationId} />
            <Dato etiqueta="Casillero" valor={formatLocation(label.locationId)} />
            <Dato etiqueta="Producto" valor={label.allergen ? `${label.productName} · Alérgeno` : label.productName} />
            <Dato etiqueta="Código" valor={label.productCode} />
            <Dato etiqueta={meters ? "Rollos" : "Sacos"} valor={`${formatInt(label.units)} ${label.unit}`} />
            <Dato etiqueta={meters ? `Mts por ${label.unit}` : "Kg por saco"} valor={formatQty(label.weightPerUnit, meters ? "m" : "kg")} />
            <Dato etiqueta={meters ? "Metros" : "Peso total"} valor={formatQty(label.weight, meters ? "m" : "kg")} />
            <Dato etiqueta="Destino" valor={destinoLabel(label.destination)} />
            <Dato etiqueta="Vencimiento" valor={label.expiresAt ? formatDate(label.expiresAt) : "—"} />
            <Dato etiqueta="Registrada" valor={formatWhen(label.createdAt)} />
          </dl>
        </div>
        <p className="mt-3 text-sm text-stone-600">{meters ? "Este QR se pega en los rollos que salieron." : "Este QR se pega en los sacos que salieron."} No sirve para despachar la paleta original.</p>
        <div className="no-print mt-3">
          <button type="button" className="btn" onClick={() => imprimirEtiqueta(label.id)}>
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
