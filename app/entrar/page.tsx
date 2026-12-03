import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { contarUsuarios, leerSesion, sesionSigueActiva } from "@/lib/usuarios";

function texto(valor: string | string[] | undefined) {
  const leido = Array.isArray(valor) ? valor[0] ?? "" : valor ?? "";
  if (!leido.startsWith("/") || leido.startsWith("//") || leido.startsWith("/entrar")) return "";
  return leido;
}

export default async function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sesion = await leerSesion();
  if (sesion && (await sesionSigueActiva(sesion))) redirect("/");
  const siguiente = texto((await searchParams).siguiente);
  const primero = (await contarUsuarios()) === 0;

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <section className="grid w-full max-w-sm gap-6">
        <div className="flex justify-center">
          <div className="rounded-md bg-white px-3 py-2 shadow-sm">
            <img src="/logo-purolomo.png" alt="Purolomo" className="h-10 w-auto" />
          </div>
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{primero ? "Crear administrador" : "Iniciar sesión"}</h1>
          <p className="mt-1 text-sm leading-6 text-stone-700">
            {primero
              ? "La primera vez se crea el usuario administrador. Después, desde Usuarios, se agregan recepcionista, pesador, calidad y consulta."
              : "Entra con tu usuario para ver el almacén."}
          </p>
        </div>
        <LoginForm modo={primero ? "crear" : "entrar"} siguiente={siguiente} />
      </section>
    </main>
  );
}
