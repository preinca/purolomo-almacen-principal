"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const groups = [
  {
    title: "Principal",
    links: [["/", "Resumen"]],
  },
  {
    title: "Operación",
    links: [
      ["/recepcion", "Recepción"],
      ["/salidas", "Salidas"],
      ["/inventario", "Inventario"],
      ["/mapa", "Mapa"],
      ["/vencimientos", "Vencimientos"],
      ["/productos", "Productos"],
    ],
  },
  {
    title: "Historial",
    links: [
      ["/etiquetas", "Etiquetas"],
      ["/historial/recepciones", "Historial de recepciones"],
      ["/historial/salidas", "Historial de salidas"],
    ],
  },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="Secciones">
      {groups.map((group) => (
        <div key={group.title} className="mb-4">
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{group.title}</p>
          <ul className="flex gap-1 overflow-x-auto md:grid md:gap-0.5">
            {group.links.map(([href, label]) => {
              const active = href === "/" ? path === "/" : path.startsWith(href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`block whitespace-nowrap rounded-lg px-3 py-2.5 text-sm ${active ? "bg-copper font-semibold text-white" : "text-white/80 hover:bg-white/10"}`}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
