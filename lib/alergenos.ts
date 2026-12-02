export function nombreEsAisladoDeSoya(name: string) {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return /\baislado\b/.test(plain) && (/\bsoya\b/.test(plain) || /\bsoja\b/.test(plain));
}

export function productoEsAlergeno(product: { name: string; allergen?: boolean }) {
  return product.allergen === true || nombreEsAisladoDeSoya(product.name);
}

export function loteEsAlergeno(
  lot: { allergen?: boolean } | undefined,
  product: { name: string; allergen?: boolean } | undefined,
) {
  if (lot?.allergen === true) return true;
  if (!product) return false;
  return productoEsAlergeno(product);
}
