import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { cerrarSesion } from "@/app/usuarios-acciones";
import { AvisosPasillo } from "@/components/avisos-pasillo";
import { Nav } from "@/components/nav";
import { menuDe, nombreRango, puedeReubicar } from "@/lib/acceso";
import { getAvisosMovimiento, getAvisosPasillo } from "@/lib/store";
import { exigirSesion } from "@/lib/usuarios";
import "./globals.css";

export const metadata: Metadata = {
  title: "Almacén principal · Purolomo",
  description: "Control de materias primas, ubicación de lotes y despacho FEFO.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#071422",
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const path = (await headers()).get("x-pathname") ?? "";
  if (path === "/entrar") {
    return (
      <html lang="es">
        <body className="min-h-screen bg-paper font-sans text-ink antialiased">{children}</body>
      </html>
    );
  }
  const sesion = await exigirSesion();
  const avisos = await getAvisosPasillo();
  const movimientos = sesion.rango === "administrador" ? await getAvisosMovimiento() : [];
  return (
    <html lang="es">
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2">
          Saltar al contenido
        </a>
        <div className="app-shell md:grid md:min-h-screen md:grid-cols-[260px_1fr]">
          <aside className="no-print flex flex-col bg-navy text-white md:sticky md:top-0 md:h-screen">
            <div className="flex items-center justify-center px-3 py-2 md:px-4 md:py-4">
              <div className="rounded-md bg-white px-2 py-1 md:py-1.5">
                <img src="/logo-purolomo.png" alt="Purolomo" className="h-7 w-auto max-w-[148px] object-contain md:h-9 md:max-w-[196px]" />
              </div>
            </div>
            <Nav groups={menuDe(sesion.rango)} />
            <p className="hidden px-5 py-4 text-[11px] text-white/35 md:block">Planta Embutidos Cagua · Almacén principal</p>
          </aside>
          <div className="flex min-w-0 flex-col bg-paper">
            <header className="no-print sticky top-0 z-20 flex items-center justify-end gap-2 border-b border-black/5 bg-white px-3 py-2.5 sm:gap-3 sm:px-5">
              <AvisosPasillo avisos={avisos} movimientos={movimientos} puedeOrdenar={puedeReubicar(sesion.rango)} />
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold leading-tight">{sesion.nombre}</p>
                <p className="text-[10px] uppercase tracking-wide text-stone-500">{nombreRango(sesion.rango)}</p>
              </div>
              <form action={cerrarSesion}>
                <button type="submit" className="h-8 rounded-lg border border-line bg-white px-2.5 text-sm font-medium hover:bg-[#f4f4f4]">
                  Salir
                </button>
              </form>
            </header>
            <main id="contenido" className="min-w-0 px-3 py-4 sm:px-4 sm:py-6 md:px-8">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
