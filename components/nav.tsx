"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Enlace } from "@/lib/acceso";

export function Nav({ groups }: { groups: { title: string; links: Enlace[] }[] }) {
  const path = usePathname();
  return (
    <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="Secciones">
        {groups.map((group) => (
          <div key={group.title} className="mb-4">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{group.title}</p>
            <ul className="flex gap-1 overflow-x-auto md:grid md:gap-0.5">
              {group.links.map((link) => {
                const active = link.href === "/" ? path === "/" : path.startsWith(link.href);
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      className={`block whitespace-nowrap rounded-lg px-3 py-2.5 text-sm ${active ? "bg-copper font-semibold text-white" : "text-white/80 hover:bg-white/10"}`}
                    >
                      {link.label}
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
