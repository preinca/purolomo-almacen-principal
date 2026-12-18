"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { buscarEtiquetas } from "@/app/actions";
import { ImprimirPlanillas } from "@/components/imprimir-planillas";
import { LabelCard, type EtiquetaVista } from "@/components/label-card";
import { PartialLabelCard, type EtiquetaParcial } from "@/components/partial-label-card";
import { AllergenMark } from "@/components/allergen-mark";
import { cifrasPaleta, formatInt, formatPiezas, formatLocation, formatQty } from "@/lib/format";
import { lotQrPayload, partialQrPayload } from "@/lib/qr";
import { esPasillo } from "@/lib/warehouse";

const TOPE = 150;

type Etiqueta = Omit<EtiquetaVista, "qr">;
type Parcial = Omit<EtiquetaParcial, "qr">;

type Resultado = {
  labels: Etiqueta[];
  parciales: Parcial[];
  totalPaletas: number;
  totalParciales: number;
};

export function LabelBrowser() {
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const paletas = resultado?.labels ?? [];
  const salidas = resultado?.parciales ?? [];
  const grupos = useMemo(() => agrupar(paletas), [paletas]);
  const pedido = useRef(0);

  async function buscar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const consulta = texto.trim();
    const id = ++pedido.current;
    setAbierta(null);
    if (consulta.length < 2) {
      setPendiente(false);
      setResultado(null);
      setAviso("Escribe al menos 2 caracteres.");
      return;
    }
    setPendiente(true);
    setAviso(null);
    const respuesta = await buscarEtiquetas(consulta);
    if (id !== pedido.current) return;
    setPendiente(false);
    if (!respuesta.ok) {
      setResultado(null);
      setAviso(respuesta.error);
      return;
    }
    if (respuesta.corta) {
      setResultado(null);
      setAviso("Escribe al menos 2 caracteres.");
      return;
    }
    setResultado(respuesta);
    if (respuesta.totalPaletas === 0 && respuesta.totalParciales === 0) setAviso("Ninguna etiqueta coincide con esa búsqueda.");
  }

  return (
    <div className="grid gap-4">
      <form onSubmit={buscar} className="no-print panel flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium">
          Lote, producto o ubicación
          <input
            value={texto}
            placeholder="Por ejemplo, 260501 o 05A10"
            onChange={(event) => setTexto(event.target.value)}
            className="field mt-0 h-11 text-base font-normal"
            autoComplete="off"
          />
        </label>
        <button type="submit" className="btn" disabled={pendiente}>
          {pendiente ? "Buscando…" : "Buscar"}
        </button>
        {resultado && resultado.totalPaletas > 0 && resultado.totalPaletas <= TOPE ? <ImprimirPlanillas labels={paletas} /> : null}
      </form>
      {aviso ? (
        <p className="rounded-xl border border-dashed border-line bg-white px-4 py-8 text-center text-sm text-stone-600">{aviso}</p>
      ) : !resultado ? (
        <p className="text-sm text-stone-700">Busca por lote, código de producto o casillero. La lista aparece al pulsar Buscar.</p>
      ) : (
        <div className="grid gap-4">
          {resultado.totalPaletas > paletas.length ? (
            <p className="text-sm text-stone-700">
              Se muestran {formatInt(paletas.length)} de {formatInt(resultado.totalPaletas)} paletas. Escribe un poco más para acotar.
            </p>
          ) : null}
          {salidas.length > 0 ? (
            <section className="overflow-hidden rounded-xl border border-line bg-card">
              <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Salidas parciales</h2>
              <ul>
                {salidas.slice(0, TOPE).map((label) => {
                  const id = `parcial:${label.id}`;
                  const abiertaEsta = abierta === id;
                  return (
                    <li key={label.id} className="border-t border-line first:border-t-0">
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-semibold">{label.lotId}</p>
                          <p className="truncate text-sm text-stone-700">
                            {label.productCode} · {label.productName}
                          </p>
                          <p className="text-xs text-stone-600">
                            {label.id} · {label.locationId}
                          </p>
                        </div>
                        <button type="button" className="btn-quiet h-8 px-2.5 text-sm" aria-expanded={abiertaEsta} onClick={() => setAbierta(abiertaEsta ? null : id)}>
                          {abiertaEsta ? "Cerrar" : "Ver etiqueta"}
                        </button>
                      </div>
                      {abiertaEsta ? (
                        <div className="border-t border-line bg-[#f4f6f8] p-3">
                          <ParcialConQr label={label} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {grupos.map((grupo) => (
            <section key={grupo.lotId} className="overflow-hidden rounded-xl border border-line bg-card">
              <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-base font-semibold">{grupo.lotId}</p>
                  <p className="text-sm text-stone-700">
                    {grupo.productCode} · {grupo.productName}
                    {grupo.allergen ? <span className="ml-2 align-middle"><AllergenMark /></span> : null}
                  </p>
                </div>
                <p className="text-sm text-stone-600">
                  {formatInt(grupo.items.length)} {grupo.items.length === 1 ? "paleta" : "paletas"}
                </p>
              </header>
              <div className="overflow-x-auto">
                <table className="sheet min-w-[640px]">
                  <thead>
                    <tr>
                      <th>Paleta</th>
                      <th>Casillero</th>
                      <th>Cantidad</th>
                      <th className="no-print">
                        <span className="sr-only">Etiqueta</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.items.map((label) => {
                      const abiertaEsta = abierta === label.id;
                      return (
                        <Fragment key={label.id}>
                          <tr className={abiertaEsta ? "bg-[#f4f6f8]" : undefined}>
                            <td className="font-mono font-semibold">{label.shared ? "Sobrante" : label.pallet != null ? `P${cifrasPaleta(label.pallet)}` : "—"}</td>
                            <td className="font-mono" title={formatLocation(label.locationId)}>
                              {esPasillo(label.locationId) ? formatLocation(label.locationId) : label.locationId}
                            </td>
                            <td className="tabular-nums">
                              {formatPiezas(label.units)} {label.unit} · {formatQty(label.weight, label.measure ?? "kg")}
                            </td>
                            <td className="no-print text-right">
                              <button type="button" className="btn-quiet h-8 px-2.5 text-sm" aria-expanded={abiertaEsta} onClick={() => setAbierta(abiertaEsta ? null : label.id)}>
                                {abiertaEsta ? "Cerrar" : "Ver etiqueta"}
                              </button>
                            </td>
                          </tr>
                          {abiertaEsta ? (
                            <tr className="bg-[#f4f6f8]">
                              <td colSpan={4} className="p-3">
                                <EtiquetaConQr label={label} />
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function agrupar(labels: Etiqueta[]) {
  const map = new Map<string, Etiqueta[]>();
  for (const label of labels) {
    const list = map.get(label.lotId) ?? [];
    list.push(label);
    map.set(label.lotId, list);
  }
  return [...map.entries()].map(([lotId, items]) => {
    const ordenadas = [...items].sort((a, b) => (a.pallet ?? 0) - (b.pallet ?? 0) || a.locationId.localeCompare(b.locationId));
    const primera = ordenadas[0];
    return {
      lotId,
      productCode: primera.productCode,
      productName: primera.productName,
      allergen: ordenadas.some((item) => item.allergen),
      items: ordenadas,
    };
  });
}

function EtiquetaConQr({ label }: { label: Etiqueta }) {
  const qr = useQr(lotQrPayload(label.lotId, label.locationId, label.shared ? 0 : label.pallet));
  if (!qr) return <p className="px-2 py-4 text-sm text-stone-600">Preparando el QR…</p>;
  return <LabelCard label={{ ...label, qr }} />;
}

function ParcialConQr({ label }: { label: Parcial }) {
  const qr = useQr(partialQrPayload(label));
  if (!qr) return <p className="px-2 py-4 text-sm text-stone-600">Preparando el QR…</p>;
  return <PartialLabelCard label={{ ...label, qr }} />;
}

function useQr(payload: string) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void import("qrcode").then((QRCode) =>
      QRCode.toDataURL(payload, { margin: 1, width: 240, errorCorrectionLevel: "M" }).then((url) => {
        if (vivo) setQr(url);
      }),
    );
    return () => {
      vivo = false;
    };
  }, [payload]);
  return qr;
}
