"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, background: "#f4f6f8", color: "#1c1917", fontFamily: "sans-serif" }}>
        <main style={{ maxWidth: 32 * 16, margin: "4rem auto", padding: "1.25rem", background: "white", borderRadius: 12 }}>
          <h1 style={{ fontSize: "1.125rem", margin: 0 }}>Esta pantalla no se pudo mostrar</h1>
          <p style={{ marginTop: "0.75rem", lineHeight: 1.6 }}>
            Reintenta. Si acabas de marcar una salida, no la repitas: puede que ya haya quedado en la bandeja.
          </p>
          <button type="button" onClick={() => reset()} style={{ marginTop: "1rem" }}>
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
