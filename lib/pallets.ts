import { formatKg } from "./format";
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
};

export type ReceptionPlan =
  | { ok: false; error: string }
  | {
      ok: true;
      pallets: PlannedPallet[];
      totalKg: number;
      totalUnits: number;
      lines: PlanLine[];
    };

export function sameWeight(left: number, right: number) {
  return Math.abs(round3(left) - round3(right)) < 0.0005;
}

export function weightGapMessage(arrangedKg: number, totalKg: number) {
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
  exceptions: { count: number | null; units: number | null; weightPerUnit: number | null }[];
}): ReceptionPlan {
  const countError = wholeNumber(input.palletCount, "Indica cuántas paletas trae el lote, hasta 400.", MAX_PALLETS);
  if (countError) return { ok: false, error: countError };
  const unitsError = wholeNumber(input.unitsPerPallet, "Indica las unidades enteras de cada paleta del arreglo.", 100000);
  if (unitsError) return { ok: false, error: unitsError };
  const kgError = kilos(input.weightPerUnit, "Indica los kilos de cada unidad en el arreglo.");
  if (kgError) return { ok: false, error: kgError };

  const palletCount = input.palletCount ?? 0;
  const unitsPerPallet = input.unitsPerPallet ?? 0;
  const weightPerUnit = input.weightPerUnit ?? 0;
  const exceptions: { count: number; units: number; weightPerUnit: number }[] = [];

  for (const row of input.exceptions) {
    if (row.count == null && row.units == null && row.weightPerUnit == null) continue;
    const rowCount = wholeNumber(row.count, "Indica cuántas paletas cambian de arreglo.", MAX_PALLETS);
    if (rowCount) return { ok: false, error: rowCount };
    const rowUnits = wholeNumber(row.units, "Indica las unidades enteras de las paletas con otro arreglo.", 100000);
    if (rowUnits) return { ok: false, error: rowUnits };
    const rowKg = kilos(row.weightPerUnit, "Indica los kilos de cada unidad en las paletas con otro arreglo.");
    if (rowKg) return { ok: false, error: rowKg };
    exceptions.push({ count: row.count ?? 0, units: row.units ?? 0, weightPerUnit: row.weightPerUnit ?? 0 });
  }

  const changed = exceptions.reduce((sum, row) => sum + row.count, 0);
  if (changed > palletCount) return { ok: false, error: "Las paletas con otro arreglo superan las paletas del lote." };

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

  const standard = palletCount - changed;
  if (standard > 0) pushGroup(standard, unitsPerPallet, weightPerUnit);
  for (const row of exceptions) pushGroup(row.count, row.units, row.weightPerUnit);

  return {
    ok: true,
    pallets,
    totalKg: round3(pallets.reduce((sum, pallet) => sum + pallet.weight, 0)),
    totalUnits: pallets.reduce((sum, pallet) => sum + pallet.units, 0),
    lines,
  };
}
