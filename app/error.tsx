"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="panel max-w-lg">
      <h1 className="text-lg font-semibold">Esta pantalla no se pudo mostrar</h1>
      <p className="mt-2 text-sm leading-6">
        La entrada ya quedó guardada. Reintenta esta pantalla. No registres la misma recepción otra vez.
      </p>
      <button className="btn mt-4" type="button" onClick={() => reset()}>
        Reintentar
      </button>
    </div>
  );
}
