import { formatInt, formatKg, formatPct, formatQty } from "@/lib/format";
import type { BalanceProducto } from "@/lib/store";
import type { LotRow, LotStatus, Measure } from "@/lib/types";

const ORDER: LotStatus[] = ["vencido", "por-vencer", "vigente"];

const FILL: Record<LotStatus, string> = {
  vencido: "#9f0a14",
  "por-vencer": "#ef8d2a",
  vigente: "#1f6b4a",
  agotado: "#a8a29e",
};

const TEXT: Record<LotStatus, string> = {
  vencido: "#9f0a14",
  "por-vencer": "#8a4b08",
  vigente: "#1f6b4a",
  agotado: "#57534e",
};

const LABEL: Record<LotStatus, string> = {
  vencido: "Vencido",
  "por-vencer": "Por vencer",
  vigente: "Vigente",
  agotado: "Agotado",
};

type Sample = Pick<LotRow, "unit" | "unitsAvailable" | "unitsReceived" | "weightAvailable" | "weightPerUnit" | "status" | "measure">;

export type Availability = {
  uniform: boolean;
  kind: Measure;
  unitLabel: string;
  received: number;
  available: number;
  quantity: number;
  remainingPct: number;
  parts: { status: LotStatus; amount: number; pct: number }[];
};

export function measureAvailability(rows: Sample[]): Availability {
  const units = new Set(rows.map((row) => row.unit));
  const medida = (row: Sample): Measure => row.measure ?? "kg";
  const kind: Measure =
    rows.length > 0 && rows.every((row) => medida(row) === medida(rows[0]!)) ? medida(rows[0]!) : "kg";
  const uniform = units.size <= 1;
  const availableOf = (row: Sample) => (uniform ? row.unitsAvailable : row.weightAvailable);
  const receivedOf = (row: Sample) => (uniform ? row.unitsReceived : row.unitsReceived * row.weightPerUnit);
  const received = rows.reduce((sum, row) => sum + receivedOf(row), 0);
  const available = rows.reduce((sum, row) => sum + availableOf(row), 0);
  const qtyLabel = kind === "m" ? "mts" : kind === "u" ? "und" : "kg";
  return {
    uniform,
    kind,
    unitLabel: uniform ? (rows[0]?.unit ?? "unidad") : qtyLabel,
    received,
    available,
    quantity: rows.reduce((sum, row) => sum + row.weightAvailable, 0),
    remainingPct: share(available, received),
    parts: ORDER.map((status) => {
      const amount = rows.filter((row) => row.status === status).reduce((sum, row) => sum + availableOf(row), 0);
      return { status, amount, pct: share(amount, available) };
    }),
  };
}

export function lotRemainingPct(available: number, received: number) {
  return share(available, received);
}

function share(part: number, total: number) {
  if (total <= 0) return 0;
  return (part / total) * 100;
}

function amountText(measure: Availability, value: number) {
  if (measure.uniform) return `${formatInt(value)} ${measure.unitLabel}`;
  if (measure.kind === "m") return formatQty(value, "m");
  if (measure.kind === "u") return formatQty(value, "u");
  return formatKg(value);
}

const BALANCE: Record<Measure, { formula: string; totales: string; despachados: string; reales: string }> = {
  kg: { formula: "kgT − kgD = KgR", totales: "kg totales", despachados: "kg despachados", reales: "kg reales" },
  m: { formula: "mT − mD = mR", totales: "metros totales", despachados: "metros despachados", reales: "metros reales" },
  u: { formula: "uT − uD = uR", totales: "unidades totales", despachados: "unidades despachadas", reales: "unidades reales" },
};

export function AvailabilitySummary({
  rows,
  title,
  showReceivedPct = true,
  balance = null,
}: {
  rows: LotRow[];
  title: string;
  showReceivedPct?: boolean;
  balance?: BalanceProducto | null;
}) {
  const medida = (row: LotRow): Measure => row.measure ?? "kg";
  const grupos: { rows: LotRow[]; title: string }[] = [
    { rows: rows.filter((row) => medida(row) === "kg"), title },
    { rows: rows.filter((row) => medida(row) === "m"), title: "Disponible en metros" },
    { rows: rows.filter((row) => medida(row) === "u"), title: "Disponible en unidades" },
  ].filter((grupo) => grupo.rows.length > 0);
  if (grupos.length > 1) {
    return (
      <>
        {grupos.map((grupo) => (
          <AvailabilitySummary
            key={grupo.title}
            rows={grupo.rows}
            title={grupo.title}
            showReceivedPct={showReceivedPct}
            balance={balance && (grupo.rows[0]?.measure ?? "kg") === balance.measure ? balance : null}
          />
        ))}
      </>
    );
  }
  const measure = measureAvailability(rows);
  const spoken = measure.parts.map((part) => `${LABEL[part.status]} ${formatPct(part.pct)} del saldo`).join(", ");
  return (
    <section className="panel">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-stone-700">
            {measure.available > 0
              ? `${amountText(measure, measure.available)} disponibles de ${amountText(measure, measure.received)} recibidos.${measure.kind === "m" && measure.uniform ? ` En total, ${formatQty(measure.quantity, "m")}.` : ""}`
              : "No queda saldo de lo recibido."}
          </p>
        </div>
        {showReceivedPct ? (
          <p className="text-right">
            <span className="block text-3xl font-semibold tabular-nums text-ink">{formatPct(measure.remainingPct)}</span>
            <span className="text-xs text-stone-700">del recibido</span>
          </p>
        ) : null}
      </div>
      <div className="mt-4 flex h-4 overflow-hidden rounded-full border border-line bg-[#e7eef4]" role="img" aria-label={spoken}>
        {measure.parts.map((part) =>
          part.amount > 0 ? <div key={part.status} style={{ flex: part.amount, minWidth: 8, background: FILL[part.status] }} /> : null,
        )}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {measure.parts.map((part) => (
          <figure key={part.status} className="min-w-0">
            <figcaption className="text-xs font-semibold" style={{ color: TEXT[part.status] }}>
              {LABEL[part.status]}
            </figcaption>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink sm:text-2xl">{formatPct(part.pct)}</p>
            <p className="text-xs tabular-nums leading-4 text-stone-700 sm:text-sm">del saldo · {amountText(measure, part.amount)}</p>
          </figure>
        ))}
      </div>
      {balance ? <BalanceLinea balance={balance} /> : null}
    </section>
  );
}

function BalanceLinea({ balance }: { balance: BalanceProducto }) {
  const texto = BALANCE[balance.measure];
  const cifras = [
    { titulo: texto.totales, valor: balance.entrado },
    { titulo: texto.despachados, valor: balance.despachado },
    { titulo: texto.reales, valor: balance.real },
  ];
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="text-sm font-semibold text-ink">{texto.formula}</p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
        {cifras.map((cifra) => (
          <figure key={cifra.titulo} className="min-w-0">
            <figcaption className="text-xs font-semibold text-stone-700">{cifra.titulo}</figcaption>
            <p className="mt-1 text-base font-semibold tabular-nums text-ink sm:text-xl">{formatQty(cifra.valor, balance.measure)}</p>
          </figure>
        ))}
      </div>
    </div>
  );
}

export function RemainingMeter({ available, received, status }: { available: number; received: number; status: LotStatus }) {
  const pct = lotRemainingPct(available, received);
  return (
    <div className="mt-1.5">
      <p className="font-semibold tabular-nums" style={{ color: TEXT[status] }}>
        {formatPct(pct)}
      </p>
      <div className="mt-1 h-1.5 w-full max-w-28 overflow-hidden rounded-full bg-[#e7eef4]" aria-hidden>
        <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, background: FILL[status] }} />
      </div>
    </div>
  );
}
