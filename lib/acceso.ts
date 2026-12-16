export type Rango = "administrador" | "consulta" | "pesador" | "calidad";

const TODOS: Rango[] = ["administrador", "consulta", "pesador", "calidad"];

const RUTAS_CONSULTA = ["/", "/inventario", "/mapa", "/vencimientos", "/productos", "/etiquetas", "/historial", "/bandeja"];
const RUTAS_RECEPCION = ["/recepcion"];
const RUTAS_PESAJE = ["/salidas"];

export type Enlace = { href: string; label: string };

export function nombreRango(rango: Rango) {
  if (rango === "administrador") return "Administrador";
  if (rango === "pesador") return "Almacenista";
  if (rango === "calidad") return "Calidad";
  return "Consulta";
}

export function puedeRecepcion(rango: Rango) {
  return rango === "administrador";
}

export function puedeSalida(rango: Rango) {
  return rango === "administrador" || rango === "pesador";
}

export function puedeReubicar(rango: Rango) {
  return rango === "administrador" || rango === "pesador";
}

export function puedeAprobarSalida(rango: Rango) {
  return rango === "calidad" || rango === "administrador";
}

function coincide(rutas: string[], pathname: string) {
  return rutas.some((ruta) => pathname === ruta || (ruta !== "/" && pathname.startsWith(`${ruta}/`)));
}

export function puedeEntrar(rango: Rango, pathname: string) {
  if (rango === "administrador") return true;
  if (pathname === "/retenidos" || pathname.startsWith("/retenidos/")) return false;
  if (rango === "calidad") return pathname !== "/usuarios" && !pathname.startsWith("/usuarios/");
  if (coincide(RUTAS_CONSULTA, pathname)) return true;
  if (rango === "pesador" && (coincide(RUTAS_RECEPCION, pathname) || pathname === "/usuarios" || pathname.startsWith("/usuarios/"))) return true;
  if (rango === "pesador" && coincide(RUTAS_PESAJE, pathname)) return true;
  return false;
}

export function menuDe(rango: Rango): { title: string; links: Enlace[] }[] {
  const grupos: { title: string; links: { href: string; label: string; roles: Rango[] }[] }[] = [
    { title: "Principal", links: [{ href: "/", label: "Resumen", roles: TODOS }] },
    {
      title: "Operación",
      links: [
        { href: "/recepcion", label: "Recepción", roles: ["administrador", "pesador", "calidad"] },
        { href: "/salidas", label: "Salidas", roles: ["administrador", "pesador", "calidad"] },
        { href: "/bandeja", label: "Bandeja de salida", roles: TODOS },
        { href: "/inventario", label: "Inventario", roles: TODOS },
        { href: "/mapa", label: "Mapa", roles: TODOS },
        { href: "/vencimientos", label: "Vencimientos", roles: TODOS },
        { href: "/productos", label: "Catálogo", roles: TODOS },
      ],
    },
    {
      title: "Historial",
      links: [
        { href: "/etiquetas", label: "Buscar Etiquetas", roles: TODOS },
        { href: "/historial/recepciones", label: "Historial de recepciones", roles: TODOS },
        { href: "/historial/salidas", label: "Historial de salidas", roles: TODOS },
        { href: "/historial/impresiones", label: "Historial de impresiones", roles: TODOS },
      ],
    },
    { title: "Administración", links: [{ href: "/usuarios", label: "Usuarios", roles: ["administrador", "pesador"] }] },
  ];
  return grupos
    .map((grupo) => ({
      title: grupo.title,
      links: grupo.links.filter((enlace) => enlace.roles.includes(rango)).map(({ href, label }) => ({ href, label })),
    }))
    .filter((grupo) => grupo.links.length > 0);
}
