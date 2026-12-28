// Formato de fechas único para toda la app: no depender del idioma del navegador.
const LOCALE = 'es-CO';

export const formatFecha = (date) => (date ? date.toLocaleDateString(LOCALE) : '—');

export const formatFechaHora = (date) => (date ? date.toLocaleString(LOCALE, { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

// "Hoy" para campos <input type="date"> en la zona horaria del usuario.
// toISOString() usa UTC: en Colombia, después de las 7 p. m. daba el día siguiente.
const pad = (n) => String(n).padStart(2, '0');
const aISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const hoyLocal = () => aISO(new Date());

export const haceUnMesLocal = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return aISO(d);
};

// ── Días sin hora (fecha de ingreso, de baja…) ──
// Se guardan a mediodía local. new Date('2026-12-28') es medianoche UTC: en Colombia ya es
// el 27 por la noche, y por eso la ficha mostraba un día antes.
export const fechaDeISO = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

// Timestamp → Date del día correcto. Lo que se guardó antes quedó exactamente a medianoche UTC:
// se reconoce por eso y se lee su día en UTC, sin tener que migrar los datos.
export const diaDeTimestamp = (ts) => {
  const d = ts?.toDate?.();
  if (!d) return null;
  return d.getTime() % 86_400_000 === 0 ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12) : d;
};

export const isoDeTimestamp = (ts) => { const d = diaDeTimestamp(ts); return d ? aISO(d) : ''; };
