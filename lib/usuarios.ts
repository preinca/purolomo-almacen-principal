import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Rango } from "@/lib/acceso";
import { claveValida, hashClave } from "@/lib/claves";
import { firmarSesion, leerFirma, type Sesion } from "@/lib/firma";

export type Usuario = {
  id: number;
  nombre: string;
  usuario: string;
  rango: Rango;
  activo: boolean;
};

type Guardado = Usuario & { clave: string };

type Archivo = { nextId: number; usuarios: Guardado[] };

const DURACION = 1000 * 60 * 60 * 12;
const COOKIE = "sesion-almacen";

let cola: Promise<unknown> = Promise.resolve();

function archivoPath() {
  return process.env.USUARIOS_DATA_PATH || path.join(process.cwd(), "data", "usuarios.json");
}

function vacio(): Archivo {
  return { nextId: 1, usuarios: [] };
}

function leerArchivo(): Archivo {
  const file = archivoPath();
  if (!fs.existsSync(file)) return vacio();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Archivo;
    if (!parsed || !Array.isArray(parsed.usuarios) || !Number.isInteger(parsed.nextId)) return vacio();
    return parsed;
  } catch {
    return vacio();
  }
}

function guardarArchivo(data: Archivo) {
  const file = archivoPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

function cambiar<T>(fn: (data: Archivo) => T): Promise<T> {
  const run = cola.then(() => {
    const data = leerArchivo();
    const result = fn(data);
    guardarArchivo(data);
    return result;
  });
  cola = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function rangoDe(valor: unknown): Rango {
  if (valor === "administrador" || valor === "recepcionista" || valor === "pesador" || valor === "consulta" || valor === "calidad") return valor;
  return "consulta";
}

function publico(usuario: Guardado): Usuario {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    usuario: usuario.usuario,
    rango: rangoDe(usuario.rango),
    activo: usuario.activo === true,
  };
}

function usesFile() {
  return Boolean(process.env.USUARIOS_DATA_PATH) || !process.env.DATABASE_URL;
}

async function leer(): Promise<Archivo> {
  if (usesFile()) return leerArchivo();
  const { connectionDied, withDb } = await import("./db");
  const consulta = () => withDb((sql) => sql`select id, nombre, usuario, clave, rango, activo from almacen.usuarios order by id`);
  let rows;
  try {
    rows = await consulta();
  } catch (error) {
    if (!connectionDied(error)) throw error;
    rows = await consulta();
  }
  const usuarios: Guardado[] = rows.map((row) => ({
    id: Number(row.id),
    nombre: String(row.nombre),
    usuario: String(row.usuario),
    clave: String(row.clave),
    rango: rangoDe(row.rango),
    activo: row.activo === true,
  }));
  return { nextId: usuarios.reduce((max, usuario) => Math.max(max, usuario.id), 0) + 1, usuarios };
}

export async function contarUsuarios() {
  return (await leer()).usuarios.length;
}

export async function listarUsuarios() {
  return (await leer())
    .usuarios.map(publico)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export function validarCuenta(input: { nombre: string; usuario: string; clave: string; rango: string }) {
  const nombre = input.nombre.trim();
  const usuario = input.usuario.trim().toLowerCase();
  const clave = input.clave;
  if (nombre.length < 2) return { ok: false as const, error: "Escribe el nombre." };
  if (!/^[a-z0-9._-]{3,20}$/.test(usuario)) {
    return { ok: false as const, error: "El usuario lleva de 3 a 20 letras o números, sin espacios." };
  }
  if (clave.length < 4) return { ok: false as const, error: "La clave tiene que tener al menos 4 caracteres." };
  if (input.rango !== "administrador" && input.rango !== "consulta" && input.rango !== "recepcionista" && input.rango !== "pesador" && input.rango !== "calidad") {
    return { ok: false as const, error: "Elige el rango del usuario." };
  }
  const rango: Rango = input.rango;
  return { ok: true as const, value: { nombre, usuario, clave, rango } };
}

export async function crearUsuario(input: { nombre: string; usuario: string; clave: string; rango: Rango }) {
  if (!usesFile()) {
    const { withDb } = await import("./db");
    return withDb(async (sql) => {
      const ya = await sql`select 1 from almacen.usuarios where usuario = ${input.usuario}`;
      if (ya.length) return { ok: false as const, error: "Ese usuario ya existe." };
      try {
        await sql`insert into almacen.usuarios (nombre, usuario, clave, rango, activo) values (${input.nombre}, ${input.usuario}, ${hashClave(input.clave)}, ${input.rango}, true)`;
      } catch (error) {
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
        if (code === "23514") return { ok: false as const, error: "La base de usuarios todavía no acepta ese rango." };
        throw error;
      }
      return { ok: true as const };
    });
  }
  return cambiar((data) => {
    if (data.usuarios.some((usuario) => usuario.usuario === input.usuario)) {
      return { ok: false as const, error: "Ese usuario ya existe." };
    }
    data.usuarios.push({
      id: data.nextId,
      nombre: input.nombre,
      usuario: input.usuario,
      clave: hashClave(input.clave),
      rango: input.rango,
      activo: true,
    });
    data.nextId += 1;
    return { ok: true as const };
  });
}

export async function crearPrimerAdministradorCuenta(input: { nombre: string; usuario: string; clave: string }) {
  if (!usesFile()) {
    const { withDb } = await import("./db");
    return withDb((sql) => sql.begin(async (tx) => {
      const filas = await tx`select count(*)::int as total from almacen.usuarios`;
      if (Number(filas[0]?.total ?? 0) > 0) return { ok: false as const, error: "Ya existe un administrador. Inicia sesión." };
      await tx`insert into almacen.usuarios (nombre, usuario, clave, rango, activo) values (${input.nombre}, ${input.usuario}, ${hashClave(input.clave)}, ${"administrador"}, true)`;
      return { ok: true as const };
    }));
  }
  return cambiar((data) => {
    if (data.usuarios.length > 0) return { ok: false as const, error: "Ya existe un administrador. Inicia sesión." };
    data.usuarios.push({
      id: data.nextId,
      nombre: input.nombre,
      usuario: input.usuario,
      clave: hashClave(input.clave),
      rango: "administrador",
      activo: true,
    });
    data.nextId += 1;
    return { ok: true as const };
  });
}

export async function autenticar(usuario: string, clave: string) {
  const buscado = usuario.trim().toLowerCase();
  const fila = (await leer()).usuarios.find((item) => item.usuario === buscado);
  if (!fila || !fila.activo) return null;
  if (!claveValida(clave, fila.clave)) return null;
  return publico(fila);
}

export async function alternarActivo(id: number, quien: Sesion) {
  if (!usesFile()) {
    const { withDb } = await import("./db");
    return withDb((sql) => sql.begin(async (tx) => {
      const filas = await tx`select id, rango, activo from almacen.usuarios where id = ${id}`;
      const fila = filas[0];
      if (!fila) return { ok: false as const, error: "No existe ese usuario." };
      if (Number(fila.id) === quien.id) return { ok: false as const, error: "No puedes desactivar tu propio usuario." };
      if (fila.activo === true && fila.rango === "administrador") {
        const otros = await tx`select id from almacen.usuarios where rango = 'administrador' and activo = true and id <> ${id}`;
        if (!otros.length) return { ok: false as const, error: "Tiene que quedar al menos un administrador activo." };
      }
      await tx`update almacen.usuarios set activo = not activo where id = ${id}`;
      return { ok: true as const };
    }));
  }
  return cambiar((data) => {
    const fila = data.usuarios.find((usuario) => usuario.id === id);
    if (!fila) return { ok: false as const, error: "No existe ese usuario." };
    if (fila.id === quien.id) return { ok: false as const, error: "No puedes desactivar tu propio usuario." };
    if (fila.activo && fila.rango === "administrador") {
      const otros = data.usuarios.filter((usuario) => usuario.rango === "administrador" && usuario.activo && usuario.id !== id);
      if (otros.length === 0) return { ok: false as const, error: "Tiene que quedar al menos un administrador activo." };
    }
    fila.activo = !fila.activo;
    return { ok: true as const };
  });
}

export async function leerSesion() {
  const jar = await cookies();
  return leerFirma(jar.get(COOKIE)?.value);
}

export async function sesionSigueActiva(sesion: Sesion) {
  const fila = (await leer()).usuarios.find((usuario) => usuario.id === sesion.id);
  return !!fila && fila.activo === true;
}

export async function guardarSesion(usuario: Usuario) {
  const token = await firmarSesion({
    id: usuario.id,
    usuario: usuario.usuario,
    nombre: usuario.nombre,
    rango: usuario.rango,
    exp: Date.now() + DURACION,
  });
  const jar = await cookies();
  jar.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DURACION / 1000 });
}

export async function borrarSesion() {
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
}

export async function exigirSesion() {
  const sesion = await leerSesion();
  if (!sesion || !(await sesionSigueActiva(sesion))) redirect("/entrar");
  return sesion;
}

export async function exigirRango(roles: Rango[]) {
  const sesion = await exigirSesion();
  if (!roles.includes(sesion.rango)) redirect("/");
  return sesion;
}
