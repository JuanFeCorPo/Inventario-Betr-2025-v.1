// ─────────────────────────────────────────────
//  Registros del historial (equipos y puestos): anular uno mal hecho sin
//  borrarlo, y mostrar los cambios con palabras y no con nombres internos.
//  Un registro anulado lleva `anulado: { por, motivo, fecha }`: sigue a la vista,
//  tachado, pero no cuenta en el cronograma ni sale en los formatos F-MAN.
//  Lógica pura.
// ─────────────────────────────────────────────

import { diaDeTimestamp } from './format';
import { CAMPOS_ESPECIFICACIONES } from '../config/constants';

const ANULABLES = ['preventivo', 'correctivo', 'novedad'];
export const sePuedeAnular = (h) => !!h?.id && ANULABLES.includes(h.tipo) && !h.anulado;
export const vigentes = (lista = []) => lista.filter(h => !h.anulado);

const diaDe = (h) => diaDeTimestamp(h?.fecha) ?? diaDeTimestamp(h?.timestamp);
const mismoDia = (a, b) => !!a && !!b && a.toDateString() === b.toDateString();
const texto = (v) => String(v ?? '').trim();

// Lo registrado en un puesto queda también en el equipo. Los registros nuevos comparten
// `registroId`; los anteriores se reconocen por tipo, día y descripción.
export const esElMismo = (a, b) => (a.registroId || b.registroId
  ? a.registroId === b.registroId
  : a.tipo === b.tipo && mismoDia(diaDe(a), diaDe(b)) && texto(a.descripcion) === texto(b.descripcion));

// Los preventivos anteriores al historial con campos solo tienen el texto
const esPreventivo = (h) => h.tipo === 'preventivo' || (!h.tipo && /^Mantenimiento preventivo/i.test(h.action ?? ''));

// `ultimoMantenimiento` que le queda al equipo al anular `anulados`.
// `registros`: todo lo que tiene en su historial y en las hojas (con lo anulado incluido o no).
// undefined = no hay que tocarlo (mandaba otra fecha); null = se queda sin ninguno.
export const ultimoTrasAnular = (actual, registros, anulados) => {
  const preventivos = anulados.filter(esPreventivo);
  if (!preventivos.some(h => mismoDia(diaDe(h), diaDeTimestamp(actual)))) return undefined;
  const quitados = new Set(anulados);
  const quedan = registros.filter(h => esPreventivo(h) && !h.anulado && !quitados.has(h));
  const invalidos = registros.filter(h => h.anulado).concat(preventivos).map(diaDe);
  // `ultimoAntes`: la fecha que tenía el equipo al registrar (sirve si es anterior al historial)
  const antes = preventivos.map(h => h.ultimoAntes).filter(f => f && !invalidos.some(d => mismoDia(d, diaDeTimestamp(f))));
  const fechas = [...quedan.map(h => h.fecha ?? h.timestamp), ...antes].filter(f => f?.toMillis);
  return fechas.sort((a, b) => b.toMillis() - a.toMillis())[0] ?? null;
};

// ── Cambios de un equipo, en palabras ──
const CAMPOS = {
  nombre: 'Nombre', categoria: 'Categoría', estado: 'Estado', condicion: 'Condición', numeroInventario: 'Nº de inventario',
  numeroSerial: 'Nº de serial', personaEncargada: 'Encargado', fechaIngreso: 'Fecha de ingreso', observaciones: 'Observaciones',
  accesorios: 'Accesorios', cargador: 'Cargador', ultimoMantenimiento: 'Último mantenimiento', sinMantenimiento: 'Sin mantenimiento',
  frecuenciaMantenimientoMeses: 'Frecuencia de mantenimiento (meses)', fecha_baja: 'Fecha de baja', motivo_baja: 'Motivo de baja', estadoDesde: 'En este estado desde',
  ...Object.fromEntries(CAMPOS_ESPECIFICACIONES.map(({ key, label }) => [key, label])),
};
const valor = (v) => (v === true ? 'Sí' : v === false || v === undefined || v === null || typeof v === 'object' ? ''
  : String(v).replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$3/$2/$1')); // las fechas del Excel llegan como 2025-03-05
// Sin los que no cambian nada ("— → —")
export const cambiosLegibles = (changes = []) => changes
  .map(c => ({ campo: CAMPOS[c.field] ?? c.field, de: valor(c.from), a: valor(c.to) }))
  .filter(c => c.de !== c.a);

export const textoAnulado = (h, formatFecha) =>
  `Anulado por ${h.anulado.por}${h.anulado.fecha?.toDate ? ` el ${formatFecha(h.anulado.fecha.toDate())}` : ''}: ${h.anulado.motivo}`;

// ── Editar un equipo: solo lo que la persona cambió ──
// `antes` = el formulario como abrió; `ahora` = como se guarda. Así, lo que otro (u otra pantalla)
// cambió mientras tanto no se devuelve a como estaba.
const plano = (v) => JSON.stringify(v === undefined || v === null || v === false || v === '' ? '' : v);
export const soloCambios = (antes, ahora) =>
  Object.fromEntries(Object.entries(ahora).filter(([k, v]) => k !== 'id' && plano(v) !== plano(antes[k])));
