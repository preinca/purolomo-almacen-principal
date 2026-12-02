"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Enlace } from "@/lib/acceso";

function activo(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function Nav({ groups }: { groups: { title: string; links: Enlace[] }[] }) {
  const path = usePathname();
  const links = groups.flatMap((group) => group.links);
  return (
    <nav className="min-h-0 flex-1 md:overflow-y-auto md:px-3 md:pb-4" aria-label="Secciones">
      <ul className="flex gap-1 overflow-x-auto px-3 pb-3 md:hidden">
        {links.map((link) => (
          <li key={link.href} className="shrink-0">
            <Link
              href={link.href}
              prefetch={false}
              aria-current={activo(path, link.href) ? "page" : undefined}
              className={`block whitespace-nowrap rounded-lg px-3 py-2 text-sm ${activo(path, link.href) ? "bg-copper font-semibold text-white" : "text-white/80 hover:bg-white/10"}`}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        {groups.map((group) => (
          <div key={group.title} className="mb-4">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{group.title}</p>
            <ul className="grid gap-0.5">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    prefetch={false}
                    aria-current={activo(path, link.href) ? "page" : undefined}
                    className={`block rounded-lg px-3 py-2.5 text-sm ${activo(path, link.href) ? "bg-copper font-semibold text-white" : "text-white/80 hover:bg-white/10"}`}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
