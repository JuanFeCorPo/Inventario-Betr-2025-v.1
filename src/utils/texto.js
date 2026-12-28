// Comparar textos sin tildes ni mayúsculas (lo usan todos los buscadores).
export const plano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// true si cada palabra del término aparece en alguno de los campos, en cualquier orden.
export const coincide = (term, campos) => {
  const palabras = plano(term).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const texto = campos.map(plano).join(' \n ');
  return palabras.every(p => texto.includes(p));
};
