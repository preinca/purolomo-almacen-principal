export type FiltroHistorial = {
  desde: string;
  hasta: string;
  lote: string;
  producto: string;
};

export type FilaHistorial = {
  createdAt: string;
  lotId: string;
  productCode: string;
  productName: string;
};

export function leerFiltroHistorial(params: { desde?: string; hasta?: string; lote?: string; producto?: string }): FiltroHistorial {
  return {
    desde: diaEscrito(params.desde),
    hasta: diaEscrito(params.hasta),
    lote: (params.lote ?? "").trim(),
    producto: (params.producto ?? "").trim(),
  };
}

export function filtroActivo(filtro: FiltroHistorial) {
  return filtro.desde !== "" || filtro.hasta !== "" || filtro.lote !== "" || filtro.producto !== "";
}

export function diaLocal(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function coincideHistorial(row: FilaHistorial, filtro: FiltroHistorial) {
  const dia = diaLocal(row.createdAt);
  const desde = filtro.desde && filtro.hasta && filtro.desde > filtro.hasta ? filtro.hasta : filtro.desde;
  const hasta = filtro.desde && filtro.hasta && filtro.desde > filtro.hasta ? filtro.desde : filtro.hasta;
  if (desde && dia < desde) return false;
  if (hasta && dia > hasta) return false;
  if (filtro.lote && !fold(row.lotId).includes(fold(filtro.lote))) return false;
  if (filtro.producto) {
    const consulta = fold(filtro.producto);
    if (!fold(`${row.productCode} ${row.productName}`).includes(consulta)) return false;
  }
  return true;
}

function diaEscrito(value: string | undefined) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? value ?? "" : "";
}

function fold(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}
