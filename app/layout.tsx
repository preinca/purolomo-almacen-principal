import type { Metadata } from "next";
import { Nav } from "@/components/nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "Almacén principal · Purolomo",
  description: "Control de materias primas, ubicación de lotes y despacho FEFO.",
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2">
          Saltar al contenido
        </a>
        <div className="md:grid md:min-h-screen md:grid-cols-[260px_1fr]">
          <aside className="no-print flex flex-col bg-navy text-white md:sticky md:top-0 md:h-screen">
            <div className="flex items-center justify-center px-4 py-4">
              <div className="rounded-md bg-white px-2 py-1.5">
                <img src="/logo-purolomo.png" alt="Purolomo" className="h-9 w-auto max-w-[196px] object-contain" />
              </div>
            </div>
            <Nav />
            <p className="mt-auto hidden px-5 py-4 text-[11px] text-white/35 md:block">Planta Embutidos Cagua · Almacén principal</p>
          </aside>
          <div className="min-w-0 bg-paper">
            <main id="contenido" className="px-4 py-6 md:px-8">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
