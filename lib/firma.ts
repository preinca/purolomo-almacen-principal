import type { Rango } from "@/lib/acceso";

const SECRETO = process.env.SESION_SECRETO || "purolomo-almacen-principal-sesion-v1";

export type Sesion = {
  id: number;
  usuario: string;
  nombre: string;
  rango: Rango;
  exp: number;
};

function bytesToBase64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64urlToBytes(value: string) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function igual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

async function firmar(cuerpo: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRETO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(cuerpo));
  return bytesToBase64url(new Uint8Array(signature));
}

export async function firmarSesion(datos: Sesion) {
  const cuerpo = bytesToBase64url(new TextEncoder().encode(JSON.stringify(datos)));
  const firma = await firmar(cuerpo);
  return `${cuerpo}.${firma}`;
}

export async function leerFirma(token: string | undefined | null): Promise<Sesion | null> {
  if (!token) return null;
  const punto = token.lastIndexOf(".");
  if (punto <= 0) return null;
  const cuerpo = token.slice(0, punto);
  const firma = token.slice(punto + 1);
  const esperada = await firmar(cuerpo);
  if (!igual(firma, esperada)) return null;
  try {
    const datos = JSON.parse(new TextDecoder().decode(base64urlToBytes(cuerpo))) as Omit<Sesion, "rango"> & { rango: string };
    if (!Number.isFinite(datos.exp) || datos.exp < Date.now()) return null;
    const rango = datos.rango === "recepcionista" ? "pesador" : datos.rango;
    if (rango !== "administrador" && rango !== "consulta" && rango !== "pesador" && rango !== "calidad") return null;
    if (!Number.isInteger(datos.id) || !datos.usuario || !datos.nombre) return null;
    return { ...datos, rango };
  } catch {
    return null;
  }
}
