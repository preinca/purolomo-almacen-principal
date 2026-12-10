"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { recibirGrupo, type ActionState } from "@/app/actions";
import { BotonPlanilla } from "@/components/boton-planilla";
import { LocationPicker } from "@/components/location-picker";
import { ProductoCampo } from "@/components/producto-campo";
import { ProveedorCampo } from "@/components/proveedor-campo";
import { formatInt, formatLocation } from "@/lib/format";
import { esPasillo } from "@/lib/warehouse";
import type { Measure, Product } from "@/lib/types";

type Modo = "empaque" | "materias";

type Arreglo = { key: number; paquetes: string; rollos: string; cada: string; total: string; confirmar: boolean };
type Etiqueta = { key: number; productId: string; lotId: string; expiresAt: string; sinVencimiento: boolean; arreglos: Arreglo[] };

function entero(raw: string) {
  if (!/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

function decimal(raw: string) {
  const value = raw.trim().replace(",", ".");
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function arregloVacio(key: number): Arreglo {
  return { key, paquetes: "", rollos: "", cada: "", total: "", confirmar: false };
}

function etiquetaVacia(key: number, productId: string): Etiqueta {
  return { key, productId, lotId: "", expiresAt: "", sinVencimiento: false, arreglos: [arregloVacio(1)] };
}

export function RecepcionVarias({
  modo,
  products,
  suppliers,
  today,
  unavailable,
  onCancel,
}: {
  modo: Modo;
  products: Product[];
  suppliers: { id: string; name: string }[];
  today: string;
  unavailable: string[];
  onCancel: () => void;
}) {
  const lista = products.filter((product) => (modo === "empaque" ? product.packaging === true : product.packaging !== true));
  const inicial = lista[0]?.id ?? "";
  const [supplierId, setSupplierId] = useState("");
  const [receivedAt, setReceivedAt] = useState(today);
  const [locations, setLocations] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [siguiente, setSiguiente] = useState(3);
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>(() => [etiquetaVacia(1, inicial), etiquetaVacia(2, inicial)]);
  const [state, action, pending] = useActionState(recibirGrupo, null as ActionState);
  const planillas = state && "saved" in state ? (state.planillas ?? []) : [];

  function actualizar(key: number, patch: Partial<Etiqueta>) {
    setEtiquetas((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function actualizarArreglo(etiquetaKey: number, arregloKey: number, patch: Partial<Arreglo>) {
    setEtiquetas((rows) =>
      rows.map((row) =>
        row.key === etiquetaKey ? { ...row, arreglos: row.arreglos.map((item) => (item.key === arregloKey ? { ...item, ...patch } : item)) } : row,
      ),
    );
  }

  const resumen = useMemo(() => lineasDe(modo, etiquetas, lista), [modo, etiquetas, lista]);
  const casilleros = modo === "empaque" ? 1 : etiquetas.length;
  const lugares = locations.slice(0, casilleros);
  const faltaLugar = lugares.length !== casilleros || lugares.some((id) => id === "");
  const payload = {
    modo,
    supplierId,
    receivedAt,
    locationId: modo === "empaque" ? (lugares[0] ?? "") : "",
    etiquetas: etiquetas.map((etiqueta, index) => ({
      productId: etiqueta.productId,
      lotId: etiqueta.lotId.trim().toUpperCase(),
      expiresAt: modo === "empaque" && etiqueta.sinVencimiento ? "N/A" : etiqueta.expiresAt,
      locationId: modo === "materias" ? (lugares[index] ?? "") : "",
      arreglos: etiqueta.arreglos.map((arreglo) => ({
        paquetes: entero(arreglo.paquetes) ?? 0,
        rollos: modo === "materias" ? 1 : (entero(arreglo.rollos) ?? 0),
        cada: decimal(arreglo.cada) ?? 0,
        total: arreglo.total.trim() === "" ? null : decimal(arreglo.total),
        confirmar: arreglo.confirmar,
      })),
    })),
  };
  const faltaVence = etiquetas.some((etiqueta) => (modo === "empaque" ? !etiqueta.sinVencimiento && etiqueta.expiresAt === "" : etiqueta.expiresAt === ""));
  const listo = resumen.ok && !faltaLugar && !faltaVence && supplierId !== "" && etiquetas.every((etiqueta) => etiqueta.lotId.trim().length >= 2);

  if (lista.length === 0) {
    return (
      <div className="panel text-sm leading-6">
        <p>{modo === "empaque" ? "No hay material de empaque en el catálogo." : "No hay materias primas en el catálogo."}</p>
        <button className="btn-quiet mt-4" type="button" onClick={onCancel}>
          Volver
        </button>
      </div>
    );
  }

  if (planillas.length > 0) {
    return (
      <div className="panel grid gap-3">
        <p role="status" className="text-sm leading-6">
          {modo === "empaque"
            ? `Quedó registrada 1 paleta con ${formatInt(planillas.length)} planillas, en el mismo casillero.`
            : `Quedaron registradas ${formatInt(planillas.length)} paletas, cada una en su casillero.`}
        </p>
        <ul className="grid gap-1 text-sm">
          {planillas.map((planilla, index) => (
            <li key={`${planilla.lotId}-${planilla.pallet}`}>
              Planilla {index + 1}: lote {planilla.loteVisible ?? planilla.lotId} · {planilla.locationId}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <BotonPlanilla pedidos={planillas} className="btn">
            Imprimir planillas
          </BotonPlanilla>
          <Link className="btn-quiet" href={`/inventario/${encodeURIComponent(planillas[0].lotId)}`}>
            Ver el lote
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="panel grid gap-4" autoComplete="off">
      <input type="hidden" name="grupo" value={JSON.stringify(payload)} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{modo === "empaque" ? "Una paleta, varias etiquetas" : "Varias materias primas"}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-700">
            {modo === "empaque"
              ? "El proveedor, la fecha y el casillero se llenan una vez. Cada arreglo de cada etiqueta genera su propia planilla, y todas ocupan la misma paleta."
              : "El proveedor y la fecha se llenan una vez. Cada materia prima tiene su arreglo, su paleta y su casillero."}
          </p>
        </div>
        <button className="btn-quiet" type="button" onClick={onCancel}>
          Volver
        </button>
      </div>
      {state && "error" in state ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
          {state.error}
        </p>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <ProveedorCampo suppliers={suppliers} value={supplierId} onChange={setSupplierId} />
        <label className="block text-sm font-medium">
          Fecha de recepción
          <input className="field" type="date" required max={today} value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} />
        </label>
      </div>
      {etiquetas.map((etiqueta, index) => {
        const product = lista.find((item) => item.id === etiqueta.productId) ?? lista[0];
        return (
          <fieldset key={etiqueta.key} className="rounded-lg border border-line p-4">
            <legend className="px-1 text-sm font-semibold">{modo === "empaque" ? `Etiqueta ${index + 1}` : `Materia prima ${index + 1}`}</legend>
            <div className="grid gap-3 md:grid-cols-2">
              <ProductoCampo products={lista} value={etiqueta.productId} onChange={(id) => actualizar(etiqueta.key, { productId: id })} />
              <label className="block text-sm font-medium">
                Lote impreso
                <input className="field font-mono uppercase" maxLength={40} value={etiqueta.lotId} onChange={(event) => actualizar(etiqueta.key, { lotId: event.target.value.toUpperCase() })} />
              </label>
              <div className="block text-sm font-medium">
                <label>
                  Fecha de vencimiento
                  <input
                    className="field disabled:bg-paper"
                    type="date"
                    min={receivedAt}
                    disabled={etiqueta.sinVencimiento}
                    value={etiqueta.expiresAt}
                    onChange={(event) => actualizar(etiqueta.key, { expiresAt: event.target.value })}
                  />
                </label>
                {modo === "empaque" ? (
                  <label className="mt-2 flex items-start gap-2 font-normal text-stone-700">
                    <input
                      className="mt-1"
                      type="checkbox"
                      checked={etiqueta.sinVencimiento}
                      onChange={(event) => actualizar(etiqueta.key, { sinVencimiento: event.target.checked })}
                    />
                    La fecha de vencimiento no aplica
                  </label>
                ) : null}
              </div>
              {product?.allergen ? <p className="text-sm text-[#9f0a14]">Este material es alérgeno.</p> : null}
            </div>
            <div className="mt-3 grid gap-3">
              {etiqueta.arreglos.map((arreglo, arregloIndex) => (
                <div key={arreglo.key} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                  <label className="block text-sm font-medium">
                    {modo === "materias" ? "Sacos" : "Paquetes"}
                    <input className="field" inputMode="numeric" value={arreglo.paquetes} onChange={(event) => actualizarArreglo(etiqueta.key, arreglo.key, { paquetes: event.target.value })} />
                  </label>
                  {modo === "empaque" ? (
                    <label className="block text-sm font-medium">
                      Rollos por paquete
                      <input className="field" inputMode="numeric" value={arreglo.rollos} onChange={(event) => actualizarArreglo(etiqueta.key, arreglo.key, { rollos: event.target.value })} />
                    </label>
                  ) : null}
                  <label className="block text-sm font-medium">
                    {modo === "materias" ? "Kilos por saco" : product?.measure === "m" ? "Metros por rollo" : "Unidades por rollo"}
                    <input className="field" inputMode="decimal" value={arreglo.cada} onChange={(event) => actualizarArreglo(etiqueta.key, arreglo.key, { cada: event.target.value })} />
                  </label>
                  <div className="flex gap-2">
                    {modo === "empaque" && etiqueta.arreglos.length > 1 ? (
                      <button
                        className="btn-quiet"
                        type="button"
                        onClick={() => actualizar(etiqueta.key, { arreglos: etiqueta.arreglos.filter((item) => item.key !== arreglo.key) })}
                      >
                        Quitar
                      </button>
                    ) : null}
                    {arregloIndex === 0 && modo === "empaque" ? (
                      <button
                        className="btn-quiet"
                        type="button"
                        onClick={() => {
                          const key = siguiente;
                          setSiguiente((value) => value + 1);
                          actualizar(etiqueta.key, { arreglos: [...etiqueta.arreglos, arregloVacio(key)] });
                        }}
                      >
                        Otro arreglo
                      </button>
                    ) : null}
                  </div>
                  <label className="block text-sm font-medium sm:col-span-2">
                    Total escrito, si quieres compararlo
                    <input className="field" inputMode="decimal" value={arreglo.total} onChange={(event) => actualizarArreglo(etiqueta.key, arreglo.key, { total: event.target.value, confirmar: false })} />
                  </label>
                  {diferencia(modo, arreglo) ? (
                    <label className="flex items-start gap-2 text-sm font-normal text-red-900 sm:col-span-2">
                      <input
                        className="mt-1"
                        type="checkbox"
                        checked={arreglo.confirmar}
                        onChange={(event) => actualizarArreglo(etiqueta.key, arreglo.key, { confirmar: event.target.checked })}
                      />
                      El cálculo no coincide. Confirmo el total escrito para la planilla.
                    </label>
                  ) : null}
                </div>
              ))}
            </div>
            {etiquetas.length > 2 ? (
              <button className="btn-quiet mt-3" type="button" onClick={() => setEtiquetas((rows) => rows.filter((row) => row.key !== etiqueta.key))}>
                Quitar {modo === "empaque" ? "etiqueta" : "materia prima"}
              </button>
            ) : null}
          </fieldset>
        );
      })}
      <button
        className="btn-quiet justify-self-start"
        type="button"
        onClick={() => {
          const key = siguiente;
          setSiguiente((value) => value + 1);
          setEtiquetas((rows) => [...rows, etiquetaVacia(key, inicial)]);
        }}
      >
        {modo === "empaque" ? "Agregar etiqueta" : "Agregar materia prima"}
      </button>
      <div aria-live="polite" className="rounded-lg bg-paper px-4 py-3 text-sm leading-6">
        {resumen.lineas.length > 0 ? (
          <ul className="grid gap-1">
            {resumen.lineas.map((linea) => (
              <li key={linea.key} className={linea.aviso ? "text-red-900" : undefined}>
                {linea.texto}
                {linea.aviso ? ` ${linea.aviso}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p>Completa el primer arreglo para ver el cierre.</p>
        )}
        <p className="mt-2 font-semibold">
          {modo === "empaque"
            ? `${formatInt(etiquetas.length)} etiquetas · ${formatInt(resumen.planillas)} planillas · ${formatInt(resumen.bultos)} bultos · 1 paleta · 1 casillero`
            : `${formatInt(etiquetas.length)} materias primas · ${formatInt(resumen.planillas)} planillas · ${formatInt(casilleros)} casilleros`}
        </p>
        {resumen.totales.map((total) => (
          <p key={total.medida}>Total: {total.texto}</p>
        ))}
        {faltaVence ? <p className="mt-1 text-red-900">Falta la fecha de vencimiento de alguna etiqueta.</p> : null}
      </div>
      <fieldset className="rounded-lg border border-line p-4">
        <legend className="px-1 text-sm font-semibold">Ubicación</legend>
        <p className="text-sm leading-6">
          {modo === "empaque" ? "Elige el casillero de la paleta. Todas las planillas salen con ese mismo lugar." : "Elige un casillero por materia prima, en el mismo orden de la lista."}
        </p>
        <button className="btn-quiet mt-3" type="button" onClick={() => setPickerOpen(true)}>
          {lugares.length > 0 ? "Cambiar ubicación" : "Elegir ubicación"}
        </button>
        {lugares.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {lugares.map((id, index) => (
              <li key={`${id}-${index}`} className="rounded-md bg-paper px-2 py-1 font-mono text-xs">
                {modo === "materias" ? `Paleta ${index + 1} · ` : ""}
                {esPasillo(id) ? formatLocation(id) : id}
              </li>
            ))}
          </ul>
        ) : null}
        {faltaLugar ? <p className="mt-2 text-sm text-red-900">{modo === "empaque" ? "Falta el casillero de la paleta." : "Falta un casillero para cada materia prima."}</p> : null}
      </fieldset>
      <LocationPicker
        open={pickerOpen}
        palletTotal={casilleros}
        unavailable={unavailable}
        value={locations}
        single={modo === "empaque"}
        sinPasillo
        onChange={setLocations}
        onClose={() => setPickerOpen(false)}
      />
      <button className="btn justify-self-start" type="submit" disabled={pending || !listo}>
        {pending ? "Guardando…" : modo === "empaque" ? `Registrar y generar ${formatInt(resumen.planillas)} planillas` : "Registrar las paletas"}
      </button>
    </form>
  );
}

function lineasDe(modo: Modo, etiquetas: Etiqueta[], products: Product[]) {
  const lineas: { key: string; texto: string; aviso: string | null; total: number; medida: Measure; bultos: number }[] = [];
  let planillas = 0;
  let bultos = 0;
  for (const etiqueta of etiquetas) {
    const product = products.find((item) => item.id === etiqueta.productId);
    const medida = product?.measure ?? (modo === "materias" ? "kg" : "u");
    for (const arreglo of etiqueta.arreglos) {
      const paquetes = entero(arreglo.paquetes);
      const rollos = modo === "materias" ? 1 : entero(arreglo.rollos);
      const cada = decimal(arreglo.cada);
      if (paquetes == null || rollos == null || cada == null || paquetes <= 0 || rollos <= 0 || cada <= 0) continue;
      const piezas = paquetes * rollos;
      const calculado = piezas * cada;
      const escrito = arreglo.total.trim() === "" ? null : decimal(arreglo.total);
      const distinto = escrito != null && Math.abs(escrito - calculado) > 0.0005;
      const confirmado = distinto && arreglo.confirmar;
      const mostrado = confirmado ? escrito : calculado;
      const base =
        modo === "materias"
          ? `${etiqueta.lotId || "sin lote"} · ${paquetes === 1 ? "1 saco" : `${paquetes} sacos`} × ${cada} kg = ${mostrado} kg`
          : textoEmpaque(etiqueta.lotId, paquetes, rollos, cada, mostrado, medida);
      const texto = confirmado ? `${base} (se usa el total confirmado; el cálculo daba ${calculado})` : base;
      let aviso: string | null = null;
      if (distinto && !arreglo.confirmar) {
        aviso = `El cálculo da ${calculado} y el total escrito es ${escrito}.`;
      }
      lineas.push({ key: `${etiqueta.key}-${arreglo.key}`, texto, aviso, total: confirmado ? escrito : calculado, medida, bultos: paquetes });
      planillas += 1;
      bultos += paquetes;
    }
  }
  const totales = new Map<Measure, number>();
  for (const linea of lineas) totales.set(linea.medida, (totales.get(linea.medida) ?? 0) + linea.total);
  const esperadas = etiquetas.reduce((suma, etiqueta) => suma + etiqueta.arreglos.length, 0);
  return {
    ok: etiquetas.length >= 2 && lineas.length === esperadas && lineas.every((linea) => linea.aviso == null),
    lineas,
    planillas,
    bultos,
    totales: [...totales.entries()].map(([medida, total]) => ({
      medida,
      texto: medida === "kg" ? `${total} kg` : medida === "m" ? `${total} m` : `${formatInt(total)} unidades`,
    })),
  };
}

function diferencia(modo: Modo, arreglo: Arreglo) {
  const paquetes = entero(arreglo.paquetes);
  const rollos = modo === "materias" ? 1 : entero(arreglo.rollos);
  const cada = decimal(arreglo.cada);
  const escrito = arreglo.total.trim() === "" ? null : decimal(arreglo.total);
  if (paquetes == null || rollos == null || cada == null || escrito == null) return false;
  return Math.abs(escrito - paquetes * rollos * cada) > 0.0005;
}

function textoEmpaque(lote: string, paquetes: number, rollos: number, cada: number, total: number, medida: Measure) {
  const unidad = medida === "m" ? "m" : "unidades";
  const cuenta = (cantidad: number, uno: string, varios: string) => `${cantidad} ${cantidad === 1 ? uno : varios}`;
  const base = paquetes === 1 && rollos === 1 ? `1 rollo × ${cada}` : `${cuenta(paquetes, "paquete", "paquetes")} × ${cuenta(rollos, "rollo", "rollos")} × ${cada}`;
  return `${lote || "sin lote"} · ${base} = ${medida === "u" ? formatInt(total) : total} ${unidad}`;
}
