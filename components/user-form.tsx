"use client";

import { useActionState } from "react";
import { crearUsuarioFormulario, type EstadoAcceso } from "@/app/usuarios-acciones";

export function UserForm() {
  const [estado, enviar, pendiente] = useActionState<EstadoAcceso, FormData>(crearUsuarioFormulario, null);

  return (
    <form action={enviar} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">
        Nombre
        <input name="nombre" required className="field" />
      </label>
      <label className="text-sm font-medium">
        Usuario
        <input name="usuario" required autoComplete="off" className="field" />
      </label>
      <label className="text-sm font-medium">
        Clave
        <input name="clave" type="password" required autoComplete="new-password" className="field" />
      </label>
      <label className="text-sm font-medium">
        Rango
        <select name="rango" defaultValue="consulta" className="field">
          <option value="consulta">Consulta</option>
          <option value="recepcionista">Recepcionista</option>
          <option value="pesador">Pesador</option>
          <option value="calidad">Calidad</option>
          <option value="administrador">Administrador</option>
        </select>
      </label>
      {estado?.error ? (
        <p role="alert" className="text-sm text-blocked sm:col-span-2">
          {estado.error}
        </p>
      ) : null}
      {estado && !estado.error ? <p className="text-sm text-free sm:col-span-2">Usuario creado.</p> : null}
      <div className="sm:col-span-2">
        <button className="btn" type="submit" disabled={pendiente}>
          {pendiente ? "Guardando…" : "Crear usuario"}
        </button>
      </div>
    </form>
  );
}
