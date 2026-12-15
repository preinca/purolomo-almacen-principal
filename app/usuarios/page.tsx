import { alternarUsuario } from "@/app/usuarios-acciones";
import { PageHeader } from "@/components/page-header";
import { UserForm } from "@/components/user-form";
import { nombreRango, type Rango } from "@/lib/acceso";
import { exigirRango, listarUsuarios, type Usuario } from "@/lib/usuarios";

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sesion = await exigirRango(["administrador", "pesador"]);
  const administra = sesion.rango === "administrador";
  const params = await searchParams;
  const error = (Array.isArray(params.error) ? params.error[0] : params.error ?? "").trim();
  const usuarios = await listarUsuarios();
  const grupos: { titulo: string; rango: Rango; vacio: string }[] = [
    { titulo: "Usuarios de administrador", rango: "administrador", vacio: "Todavía no hay administradores." },
    { titulo: "Usuarios de almacenista", rango: "pesador", vacio: "Todavía no hay almacenistas." },
    { titulo: "Usuarios de calidad", rango: "calidad", vacio: "Todavía no hay usuarios de calidad." },
    { titulo: "Usuarios de consulta", rango: "consulta", vacio: "Todavía no hay usuarios de consulta." },
  ];

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <PageHeader
        title="Usuarios"
        lede="El administrador usa todo el almacén. El almacenista marca salidas y mueve paletas. Calidad las aprueba en la bandeja. Consulta solo visualiza."
      />
      {error ? (
        <p role="alert" className="text-sm text-blocked">
          {error}
        </p>
      ) : null}
      {administra ? (
        <section className="panel">
          <h2 className="font-semibold">Nuevo usuario</h2>
          <div className="mt-4">
            <UserForm />
          </div>
        </section>
      ) : (
        <p className="panel text-sm text-stone-700">Puedes ver los usuarios. Crearlos o activarlos corresponde al administrador.</p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {grupos.map((grupo) => (
          <Grupo key={grupo.rango} titulo={grupo.titulo} usuarios={usuarios.filter((usuario) => usuario.rango === grupo.rango)} vacio={grupo.vacio} administra={administra} />
        ))}
      </div>
      <p className="text-xs text-stone-500">Rangos disponibles: {grupos.map((grupo) => nombreRango(grupo.rango)).join(", ")}.</p>
    </div>
  );
}

function Grupo({ titulo, usuarios, vacio, administra }: { titulo: string; usuarios: Usuario[]; vacio: string; administra: boolean }) {
  return (
    <section className="panel">
      <h2 className="font-semibold">{titulo}</h2>
      {usuarios.length === 0 ? (
        <p className="mt-3 text-sm text-stone-600">{vacio}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {usuarios.map((usuario) => (
            <li key={usuario.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
              <div>
                <p className="font-medium">{usuario.nombre}</p>
                <p className="text-sm text-stone-600">
                  {usuario.usuario}
                  {usuario.activo ? "" : " · inactivo"}
                </p>
              </div>
              {administra ? (
                <form action={alternarUsuario}>
                  <input type="hidden" name="id" value={usuario.id} />
                  <button type="submit" className="text-sm font-semibold text-copper underline">
                    {usuario.activo ? "Desactivar" : "Activar"}
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
