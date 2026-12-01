import Link from "next/link";
import { DESTINOS } from "@/lib/destinos";
import type { ExitDestination } from "@/lib/types";

export function DestinationPicker({ selected, producto }: { selected: ExitDestination | null; producto: string | null }) {
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold">Elige el destino de la salida</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DESTINOS.map((destino) => {
          const params = new URLSearchParams({ destino: destino.id });
          if (producto && destino.id !== "descarte") params.set("producto", producto);
          const active = selected === destino.id;
          return (
            <Link
              key={destino.id}
              href={`/salidas?${params}`}
              aria-current={active ? "true" : undefined}
              className={`rounded-xl border px-3 py-4 text-center text-sm font-semibold ${active ? "border-copper bg-copper text-white" : "border-line bg-card text-ink hover:border-copper"}`}
            >
              {destino.label}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
