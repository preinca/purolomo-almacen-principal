import type { LotStatus } from "@/lib/types";

const styles: Record<LotStatus, [string, string]> = {
  vigente: ["Vigente", "bg-emerald-100 text-emerald-950"],
  "por-vencer": ["Por vencer", "bg-amber-100 text-amber-950"],
  vencido: ["Vencido", "bg-red-100 text-red-950"],
  agotado: ["Agotado", "bg-stone-200 text-stone-700"],
};

export function StatusPill({ status }: { status: LotStatus }) {
  const [label, className] = styles[status];
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>{label}</span>;
}

export function ImpresoPill({ veces }: { veces: number }) {
  return <span className="inline-flex rounded-full bg-[#e7eef4] px-2 py-0.5 text-xs font-semibold text-ink">Imprimido x {veces}</span>;
}
