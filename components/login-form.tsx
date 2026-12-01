"use client";

import { useActionState } from "react";
import { crearPrimerAdministrador, entrar, type EstadoAcceso } from "@/app/usuarios-acciones";

export function LoginForm({ modo, siguiente }: { modo: "entrar" | "crear"; siguiente: string }) {
  const accion = modo === "entrar" ? entrar : crearPrimerAdministrador;
  const [estado, enviar, pendiente] = useActionState<EstadoAcceso, FormData>(accion, null);

  return (
    <form action={enviar} className="grid gap-3">
      <input type="hidden" name="siguiente" value={siguiente} />
      {modo === "crear" ? (
        <label className="text-sm font-medium">
          Nombre
          <input name="nombre" required autoComplete="name" className="field" />
        </label>
      ) : null}
      <label className="text-sm font-medium">
        Usuario
        <input name="usuario" required autoComplete="username" className="field" />
      </label>
      <label className="text-sm font-medium">
        Clave
        <input name="clave" type="password" required autoComplete={modo === "crear" ? "new-password" : "current-password"} className="field" />
      </label>
      {modo === "crear" ? (
        <label className="text-sm font-medium">
          Repetir clave
          <input name="repetir" type="password" required autoComplete="new-password" className="field" />
        </label>
      ) : null}
      {estado?.error ? (
        <p role="alert" className="text-sm text-blocked">
          {estado.error}
        </p>
      ) : null}
      <button className="btn" type="submit" disabled={pendiente}>
        {pendiente ? "Entrando…" : modo === "crear" ? "Crear administrador" : "Entrar"}
      </button>
    </form>
  );
}
