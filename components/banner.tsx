const messages: Record<string, string> = {
  entrada: "Entrada registrada. Imprime las etiquetas, descarga la planilla 22-LIF-018 y, aparte, la lista para quien coloca las paletas.",
  salida: "Salida registrada. Queda saldo en la misma ubicación.",
  "salida-parcial": "Salida parcial registrada. Imprime el QR para pegarlo en esos sacos. La paleta original conserva el resto.",
  "salida-libre": "Salida registrada. La ubicación del QR quedó libre.",
  descarte: "Descarte registrado. Esos kilos se descontaron de la paleta original.",
  "descarte-libre": "Descarte registrado. La paleta quedó sin saldo y la ubicación se liberó.",
  reubicacion: "El lote quedó en un rack. Reimprime la etiqueta para que el QR lleve la ubicación nueva.",
  cambio: "La paleta cambió de casillero. Imprime de nuevo su etiqueta: el QR anterior ya no sirve para la salida.",
  producto: "Producto agregado al catálogo.",
  alergeno: "La materia prima quedó identificada.",
  empaque: "El producto quedó clasificado.",
  bandeja: "La salida quedó en la bandeja. La paleta sigue en su casillero hasta que Calidad la apruebe.",
  rechazada: "La salida se rechazó. La paleta sigue en su casillero.",
};

export function Banner({ code, error }: { code?: string; error?: string }) {
  if (error) {
    return (
      <p role="alert" className="no-print mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
        {error}
      </p>
    );
  }
  const message = code ? messages[code] : undefined;
  if (!message) return null;
  return (
    <p role="status" className="no-print mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
      {message}
    </p>
  );
}
