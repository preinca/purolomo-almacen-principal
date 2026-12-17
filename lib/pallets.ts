import { formatKg, formatQty } from "./format";
import type { Measure } from "./types";
import { round3 } from "./warehouse";

export const MAX_PALLETS = 400;

export type PlannedPallet = {
  units: number;
  weightPerUnit: number;
  weight: number;
};

export type PlanLine = {
  count: number;
  units: number;
  weightPerUnit: number;
  palletKg: number;
  totalKg: number;
  shared?: boolean;
};

export type ReceptionPlan =
  | { ok: false; error: string }
  | {
      ok: true;
      pallets: PlannedPallet[];
      rider: PlannedPallet | null;
      riders: PlannedPallet[];
      totalKg: number;
      totalUnits: number;
      lines: PlanLine[];
    };

export function inicioArregloParcial(plan: ReceptionPlan) {
  if (!plan.ok) return null;
  const primero = plan.lines.find((line) => line.shared !== true);
  if (!primero || plan.pallets.length <= primero.count) return null;
  return primero.count;
}

export function sameWeight(left: number, right: number) {
  return Math.abs(round3(left) - round3(right)) < 0.0005;
}

export function weightGapMessage(arrangedKg: number, totalKg: number, measure: Measure = "kg") {
  if (measure === "m") return `El arreglo suma ${formatQty(arrangedKg, "m")} y los metros totales son ${formatQty(totalKg, "m")}.`;
  if (measure === "u") return `El arreglo suma ${formatQty(arrangedKg, "u")} y las unidades totales son ${formatQty(totalKg, "u")}.`;
  return `El arreglo suma ${formatKg(arrangedKg)} y los kilos totales son ${formatKg(totalKg)}.`;
}

function wholeNumber(value: number | null, message: string, max: number) {
  if (value == null || !Number.isInteger(value) || value <= 0 || value > max) return message;
  return null;
}

function kilos(value: number | null, message: string) {
  if (value == null || !(value > 0) || value > 100000) return message;
  return null;
}

export function planReception(input: {
  palletCount: number | null;
  unitsPerPallet: number | null;
  weightPerUnit: number | null;
  packaging?: boolean;
  measure?: Measure;
  exceptions: { count: number | null; units: number | null; weightPerUnit: number | null }[];
}): ReceptionPlan {
  const meters = input.measure === "m";
  const unidades = input.measure === "u";
  const countError = wholeNumber(input.palletCount, "Indica cuántas paletas trae el lote, hasta 400.", MAX_PALLETS);
  if (countError) return { ok: false, error: countError };
  const unitsError = wholeNumber(input.unitsPerPallet, "Indica las unidades enteras de cada paleta del arreglo.", 100000);
  if (unitsError) return { ok: false, error: unitsError };
  const kgError = kilos(
    input.weightPerUnit,
    meters ? "Indica los metros de cada rollo en el arreglo." : unidades ? "Indica las unidades de cada bulto en el arreglo." : "Indica los kilos de cada unidad en el arreglo.",
  );
  if (kgError) return { ok: false, error: kgError };

  const palletCount = input.palletCount ?? 0;
  const unitsPerPallet = input.unitsPerPallet ?? 0;
  const weightPerUnit = input.weightPerUnit ?? 0;
  const exceptions: { count: number; units: number; weightPerUnit: number }[] = [];
  const riders: { units: number; weightPerUnit: number }[] = [];

  for (const row of input.exceptions) {
    if (row.count == null && row.units == null && row.weightPerUnit == null) continue;
    if (row.count == null || !Number.isInteger(row.count) || row.count < 0 || row.count > MAX_PALLETS) {
      return { ok: false, error: "Indica cuántas paletas lleva el arreglo que se añade." };
    }
    if (row.count === 0 && !input.packaging) return { ok: false, error: "Solo el material de empaque puede registrar un sobrante sin paleta." };
    const rowUnits = wholeNumber(row.units, row.count === 0 ? "Indica las unidades enteras del sobrante." : "Indica las unidades enteras de cada paleta del arreglo que se añade.", 100000);
    if (rowUnits) return { ok: false, error: rowUnits };
    const rowKg = kilos(
      row.weightPerUnit,
      row.count === 0
        ? meters
          ? "Indica los metros de cada rollo del sobrante."
          : unidades
            ? "Indica las unidades de cada bulto del sobrante."
            : "Indica los kilos de cada unidad del sobrante."
        : meters
          ? "Indica los metros de cada rollo en el arreglo que se añade."
          : unidades
            ? "Indica las unidades de cada bulto en el arreglo que se añade."
            : "Indica los kilos de cada unidad en el arreglo que se añade.",
    );
    if (rowKg) return { ok: false, error: rowKg };
    if (row.count === 0) {
      riders.push({ units: row.units ?? 0, weightPerUnit: row.weightPerUnit ?? 0 });
      continue;
    }
    exceptions.push({ count: row.count, units: row.units ?? 0, weightPerUnit: row.weightPerUnit ?? 0 });
  }

  const added = exceptions.reduce((sum, row) => sum + row.count, 0);
  if (palletCount + added > MAX_PALLETS) return { ok: false, error: "Son demasiadas paletas para una sola recepción." };

  const lines: PlanLine[] = [];
  const pallets: PlannedPallet[] = [];
  const pushGroup = (count: number, units: number, eachKg: number) => {
    const palletKg = round3(units * eachKg);
    const group: PlannedPallet[] = [];
    for (let index = 0; index < count; index += 1) group.push({ units, weightPerUnit: eachKg, weight: palletKg });
    pallets.push(...group);
    lines.push({
      count,
      units,
      weightPerUnit: eachKg,
      palletKg,
      totalKg: round3(group.reduce((sum, pallet) => sum + pallet.weight, 0)),
    });
  };

  if (palletCount > 0) pushGroup(palletCount, unitsPerPallet, weightPerUnit);
  for (const row of exceptions) pushGroup(row.count, row.units, row.weightPerUnit);
  const sobrantes = riders.map((item) => ({ units: item.units, weightPerUnit: item.weightPerUnit, weight: round3(item.units * item.weightPerUnit) }));
  for (const sobrante of sobrantes) {
    lines.push({
      count: 0,
      units: sobrante.units,
      weightPerUnit: sobrante.weightPerUnit,
      palletKg: sobrante.weight,
      totalKg: sobrante.weight,
      shared: true,
    });
  }

  return {
    ok: true,
    pallets,
    rider: sobrantes[0] ?? null,
    riders: sobrantes,
    totalKg: round3(pallets.reduce((sum, pallet) => sum + pallet.weight, 0) + sobrantes.reduce((sum, item) => sum + item.weight, 0)),
    totalUnits: pallets.reduce((sum, pallet) => sum + pallet.units, 0) + sobrantes.reduce((sum, item) => sum + item.units, 0),
    lines,
  };
}
