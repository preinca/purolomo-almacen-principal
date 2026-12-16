"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { Html5Qrcode } from "html5-qrcode";
import Link from "next/link";
import { dispatchScanned, previewQrDispatch, type TrayState } from "@/app/actions";
import { AllergenMark } from "@/components/allergen-mark";
import { cifrasPaleta, expiryPhrase, formatDate, formatInt, formatQty, formatLocation } from "@/lib/format";
import type { Measure } from "@/lib/types";
import type { ExitDestination } from "@/lib/types";

type Preview = {
  qr: string;
  lotId: string;
  locationId: string;
  printedLocationId: string | null;
  productCode: string;
  productName: string;
  unit: string;
  measure?: Measure;
  units: number;
  weight: number;
  reserved?: boolean;
  weightPerUnit: number;
  pallet: number | null;
  shared?: boolean;
  expiresAt: string;
  expired: boolean;
  priority: number | null;
  allergen: boolean;
  retenido?: boolean;
};

export function ExitScanner({ destination }: { destination: ExitDestination }) {
  const [camera, setCamera] = useState(false);
  const [manual, setManual] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [units, setUnits] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [tray, sendTray, sending] = useActionState<TrayState, FormData>(dispatchScanned, null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (!camera) return;
    let cancel = false;
    const config = { fps: 8, qrbox: { width: 220, height: 220 } };
    const timeout = window.setTimeout(() => {
      if (cancel) return;
      const video = document.querySelector("#lector-qr video");
      if (!video) setError("La cámara no respondió. Permite el acceso en el navegador o pega el código del QR.");
    }, 8000);

    async function run() {
      const { Html5Qrcode } = await import("html5-qrcode");
      if (cancel) return;
      const scanner = new Html5Qrcode("lector-qr", { verbose: false });
      scannerRef.current = scanner;
      const onScan = async (text: string) => {
        if (cancel) return;
        cancel = true;
        await stopScanner(scanner);
        setCamera(false);
        await identify(text, setPreview, setUnits, setNota, setError, setPending, destination === "descarte");
      };
      try {
        await scanner.start({ facingMode: "environment" }, config, onScan, () => undefined);
      } catch {
        if (cancel) return;
        await scanner.start({ facingMode: "user" }, config, onScan, () => undefined);
      }
      if (cancel) await stopScanner(scanner);
    }

    run().catch((caught) => {
      if (cancel) return;
      setCamera(false);
      setError(cameraMessage(caught));
    });

    return () => {
      cancel = true;
      window.clearTimeout(timeout);
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) void stopScanner(scanner);
    };
  }, [camera, destination]);

  const discard = destination === "descarte";
  const measure = preview?.measure ?? "kg";
  const sacks = Number(units);
  const sackCount = Number.isInteger(sacks) && sacks >= 1 && preview != null && sacks <= preview.units ? sacks : 0;
  const kilos = preview != null && sackCount > 0 ? sackCount * preview.weightPerUnit : 0;
  const fullExit = preview != null && units !== "" && Number(units) === preview.units;
  const fueraDeFefo = !discard && preview != null && preview.priority != null && preview.priority > 1;

  return (
    <section className="panel grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{discard ? "Escanear paleta a descartar" : "Escanear salida"}</h2>
          <p className="mt-1 text-sm text-[#5c5c5c]">
            {discard
              ? measure === "m"
                ? "Escanea el QR de la paleta e indica los rollos. Esos metros se descuentan de la paleta original."
                : measure === "u"
                  ? "Escanea el QR de la paleta e indica las unidades. Ese saldo se descuenta de la paleta original."
                  : "Escanea el QR de la paleta e indica los sacos. Esos kilos se descuentan de la paleta original."
              : "La cámara lee el QR del lote. Ese código trae la ubicación y, si retiras todo el saldo, el espacio queda libre."}
          </p>
        </div>
        {camera ? (
          <button type="button" className="btn-quiet" onClick={() => setCamera(false)}>
            Cerrar cámara
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => { setError(null); setCamera(true); }}>
            Activar cámara
          </button>
        )}
      </div>
      {camera ? <div id="lector-qr" className="mx-auto w-full max-w-sm overflow-hidden rounded-lg bg-navy" /> : null}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void identify(manual, setPreview, setUnits, setNota, setError, setPending, discard);
        }}
      >
        <label className="min-w-64 flex-1 text-sm font-medium">
          Código del QR
          <input className="field font-mono" value={manual} onChange={(event) => setManual(event.target.value)} placeholder="LT-2026-008|01A01" aria-label="Código del QR" />
        </label>
        <button className="btn-quiet" type="submit" disabled={pending || manual.trim() === ""}>
          Identificar
        </button>
      </form>
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {error}
        </p>
      ) : null}
      {tray && "saved" in tray ? (
        <p className="text-sm text-[#143d2c]">
          {tray.message}{" "}
          <Link href="/bandeja" prefetch={false} className="font-semibold text-copper hover:underline">
            Abrir bandeja
          </Link>
        </p>
      ) : preview ? (
        <form action={sendTray} className="grid gap-3 rounded-lg border border-line bg-paper p-4">
          <input type="hidden" name="qr" value={preview.qr} />
          <input type="hidden" name="destino" value={destination} />
          <p className="font-mono text-lg font-semibold">{preview.lotId}</p>
          <p>
            {preview.productCode} · {preview.productName}
            {preview.shared ? " · Sobrante, comparte casillero" : preview.pallet != null ? ` · Paleta ${cifrasPaleta(preview.pallet)}` : ""}
          </p>
          {preview.allergen ? <p><AllergenMark /></p> : null}
          <p>
            <span className="font-mono">{preview.locationId}</span> · {formatLocation(preview.locationId)}
          </p>
          {preview.printedLocationId ? (
            <p className="text-sm">
              El QR impreso dice <span className="font-mono">{preview.printedLocationId}</span>. La paleta está ahora en <span className="font-mono">{preview.locationId}</span>.
            </p>
          ) : null}
          <p className="tabular-nums">
            Saldo {formatInt(preview.units)} {preview.unit} · {formatQty(preview.weight, measure)}
          </p>
          <p>
            Vence {formatDate(preview.expiresAt)} · {expiryPhrase(preview.expiresAt)}
          </p>
          {!discard && preview.priority != null && preview.priority > 1 ? (
            <p className="text-sm text-[#8a6a10]">FEFO recomienda otro lote antes. Confirma la salida solo si retiraste este.</p>
          ) : null}
          {preview.units <= 0 ? (
            <p className="text-sm text-stone-700">Esta paleta ya está completa en la bandeja de salida.</p>
          ) : preview.retenido && !discard ? (
            <p className="text-sm text-stone-700">Este lote está retenido. Solo puede salir con destino de descarte hasta que el administrador lo libere.</p>
          ) : preview.expired && !discard ? (
            <p className="text-sm text-blocked">Este lote está vencido y no se despacha.</p>
          ) : (
            <div className="grid gap-3">
              {preview.reserved ? <p className="text-sm text-stone-600">Parte de esta paleta ya espera en la bandeja. Puedes marcar el saldo que queda.</p> : null}
              {preview.expired ? <p className="text-sm text-blocked">Este lote está vencido. El descarte se envía a la bandeja y, si Calidad lo aprueba, se descuenta de la paleta.</p> : null}
              {fueraDeFefo ? (
                <label className="text-sm font-medium">
                  Observación
                  <textarea
                    className="field min-h-20"
                    name="observacion"
                    required
                    value={nota}
                    onChange={(event) => setNota(event.target.value)}
                    maxLength={240}
                    placeholder="Por qué se saca esta paleta y no la que FEFO recomienda"
                  />
                </label>
              ) : null}
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-medium">
                  {discard
                    ? measure === "m"
                      ? "Rollos a descartar"
                      : measure === "u"
                        ? "Unidades a descartar"
                        : "Sacos a descartar"
                    : measure === "m"
                      ? "Rollos que salen"
                      : measure === "u"
                        ? "Unidades que salen"
                        : "Paquetes que salen"}
                  <input
                    className="field w-28"
                    name="units"
                    type="number"
                    min={1}
                    max={preview.units}
                    step={1}
                    required
                    value={units}
                    onChange={(event) => setUnits(event.target.value)}
                  />
                </label>
                <button className="btn" type="submit" disabled={sending || (fueraDeFefo && nota.trim() === "")}>
                  {sending ? "Enviando…" : "Enviar a la bandeja"}
                </button>
              </div>
              {tray && "error" in tray ? (
                <p role="alert" className="text-sm text-blocked">
                  {tray.error}
                </p>
              ) : null}
              <p className="text-sm">La paleta sigue en su casillero hasta que Calidad apruebe.</p>
              {!discard && !fullExit && sackCount > 0 ? (
                <p className="text-sm">
                  Si Calidad aprueba, se imprime un QR para pegar en estos {formatInt(sackCount)}{" "}
                  {measure === "m" || measure === "u" ? preview.unit : "sacos"} ({formatQty(kilos, measure)}). La paleta original conserva el resto.
                </p>
              ) : null}
              {discard && sackCount > 0 ? (
                <p className="text-sm tabular-nums">
                  Si Calidad aprueba, se descuentan {formatQty(kilos, measure)} de la paleta. Quedarían {formatInt(preview.units - sackCount)} {preview.unit} ·{" "}
                  {formatQty(preview.weight - kilos, measure)}.
                </p>
              ) : null}
            </div>
          )}
        </form>
      ) : null}
    </section>
  );
}

async function identify(
  raw: string,
  setPreview: (value: Preview | null) => void,
  setUnits: (value: string) => void,
  setNota: (value: string) => void,
  setError: (value: string | null) => void,
  setPending: (value: boolean) => void,
  leaveUnitsEmpty: boolean,
) {
  setPending(true);
  setError(null);
  const result = await previewQrDispatch(raw);
  setPending(false);
  if (!result.ok) {
    setPreview(null);
    setNota("");
    setError(result.error);
    return;
  }
  setPreview(result.preview);
  setUnits(leaveUnitsEmpty ? "" : String(result.preview.units));
  setNota("");
}

async function stopScanner(scanner: Html5Qrcode) {
  try {
    if (scanner.isScanning) await scanner.stop();
  } catch {
    /* La cámara ya estaba cerrada. */
  }
  try {
    scanner.clear();
  } catch {
    /* El visor ya se desmontó. */
  }
}

function cameraMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return "El navegador no dio permiso para usar la cámara.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No se encontró una cámara disponible.";
  return "No se pudo activar la cámara. Puedes pegar el código del QR.";
}
