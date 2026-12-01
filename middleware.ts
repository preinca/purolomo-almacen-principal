import { NextResponse, type NextRequest } from "next/server";
import { puedeEntrar } from "@/lib/acceso";
import { leerFirma } from "@/lib/firma";

const COOKIE = "sesion-almacen";

function seguir(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/entrar") return seguir(request);

  const sesion = await leerFirma(request.cookies.get(COOKIE)?.value);
  if (!sesion) {
    const url = request.nextUrl.clone();
    url.pathname = "/entrar";
    url.search = pathname === "/" ? "" : `siguiente=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  if (!puedeEntrar(sesion.rango, pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return seguir(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo-purolomo.png).*)"],
};
