"use client";

export function DispatchPicker({
  products,
  selected,
  destino,
}: {
  products: { id: string; code: string; name: string }[];
  selected: string;
  destino: string;
}) {
  return (
    <form action="/salidas" className="panel">
      <input type="hidden" name="destino" value={destino} />
      <label className="block text-sm font-semibold" htmlFor="materia-prima">
        Selecciona la materia prima que vas a despachar
        <select
          id="materia-prima"
          className="field"
          name="producto"
          defaultValue={selected}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
        >
          <option value="">Todas, en orden FEFO</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.code} · {product.name}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}
