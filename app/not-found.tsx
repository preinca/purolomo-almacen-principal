import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel max-w-lg">
      <h1 className="text-lg font-semibold">No encontramos esa página</h1>
      <p className="mt-2 text-sm">El lote o la ruta no están en este almacén.</p>
      <Link href="/" className="btn mt-4">
        Volver al resumen
      </Link>
    </div>
  );
}
