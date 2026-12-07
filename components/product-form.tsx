"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createProduct, type ActionState } from "@/app/actions";

export function ProductForm() {
  const router = useRouter();
  const [generation, setGeneration] = useState(0);
  const [packaging, setPackaging] = useState(false);
  const [packagingMeasure, setPackagingMeasure] = useState<"m" | "u">("m");
  const [state, action, pending] = useActionState<ActionState, FormData>(createProduct, null);
  const saved = state && "saved" in state ? state : null;
  const refreshed = useRef<ActionState>(null);

  useEffect(() => {
    if (!saved || refreshed.current === state) return;
    refreshed.current = state;
    setGeneration((current) => current + 1);
    setPackaging(false);
    setPackagingMeasure("m");
    router.refresh();
  }, [saved, state, router]);

  return (
    <form action={action} className="panel grid gap-4 md:grid-cols-4">
      {state && "error" in state ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 md:col-span-4">
          {state.error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950 md:col-span-4">
          {saved.packaging ? "Producto agregado. Quedó como material de empaque." : saved.allergen ? "Producto agregado. Quedó identificado como alérgeno." : "Producto agregado al catálogo."}
        </p>
      ) : null}
      <div key={generation} className="grid gap-4 md:col-span-4 md:grid-cols-4">
        <label className="text-sm font-medium md:col-span-1">
          Código
          <input className="field font-mono" name="code" required maxLength={20} placeholder="MP-0001" />
        </label>
        <label className="text-sm font-medium md:col-span-2">
          Nombre
          <input className="field" name="name" required maxLength={80} placeholder="Nombre de la materia prima" />
        </label>
        <label className="text-sm font-medium">
          Presentación
          <input className="field" name="unit" required maxLength={20} placeholder="saco, caja, rollo" />
        </label>
        <label className="flex items-center gap-2 text-sm font-medium md:col-span-2">
          <input className="h-4 w-4 accent-[#e30613]" name="allergen" type="checkbox" />
          Es alérgeno
        </label>
        <label className="flex items-center gap-2 text-sm font-medium md:col-span-2">
          <input
            className="h-4 w-4 accent-[#e30613]"
            name="packaging"
            type="checkbox"
            checked={packaging}
            onChange={(event) => setPackaging(event.target.checked)}
          />
          Es material de empaque
        </label>
        {packaging ? (
          <fieldset className="grid gap-2 rounded-lg border border-line p-3 md:col-span-4">
            <legend className="px-1 text-sm font-semibold">Medida en la planilla</legend>
            <p className="text-sm text-stone-600">Elige cómo se recibe y se totaliza este empaque en recepción.</p>
            <div className="flex flex-wrap gap-4 text-sm font-medium">
              <label className="flex items-center gap-2">
                <input
                  className="h-4 w-4 accent-[#e30613]"
                  name="packagingMeasure"
                  type="radio"
                  value="m"
                  checked={packagingMeasure === "m"}
                  onChange={() => setPackagingMeasure("m")}
                  required={packaging}
                />
                Metros
              </label>
              <label className="flex items-center gap-2">
                <input
                  className="h-4 w-4 accent-[#e30613]"
                  name="packagingMeasure"
                  type="radio"
                  value="u"
                  checked={packagingMeasure === "u"}
                  onChange={() => setPackagingMeasure("u")}
                />
                Unidades
              </label>
            </div>
          </fieldset>
        ) : null}
        <p className="text-sm text-stone-600 md:col-span-4">
          Las materias primas se reciben en kilogramos. El empaque puede ser en metros o en unidades. Alérgeno y empaque se indican solo al crear el producto.
        </p>
      </div>
      <div className="md:col-span-4">
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Agregar al catálogo"}
        </button>
      </div>
    </form>
  );
}