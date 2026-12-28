// ─────────────────────────────────────────────
//  src/utils/maintenance.js
//  Cálculo de mantenimiento preventivo (Laptops / CPU)
// ─────────────────────────────────────────────

import { CATEGORIAS_CON_MANTENIMIENTO, FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT } from '../config/constants';
import { diaDeTimestamp } from './format';

const MS_POR_DIA = 86_400_000;

export const GRUPOS_URGENCIA = [
  { key: 'vencido',     label: 'Vencidos' },
  { key: 'esta-semana', label: 'Esta semana' },
  { key: 'este-mes',    label: 'Este mes' },
  { key: 'proximo',     label: 'Próximos' },
];

// Fuera de Servicio se excluye igual que De Baja: mientras el equipo está
// dañado y no se le va a hacer mantenimiento (ej. falla de board), no tiene
// sentido seguir avisando — vuelve a aparecer solo si su estado cambia.
// `sinMantenimiento` es la exclusión manual (equipos en backup sin uso),
// independiente del estado — se marca desde el formulario del equipo.
export function aplicaMantenimiento(item) {
  return CATEGORIAS_CON_MANTENIMIENTO.includes(item?.categoria)
    && item?.sinMantenimiento !== true
    && item?.estado !== 'De Baja'
    && item?.estado !== 'Fuera de Servicio';
}

// Días de calendario entre dos fechas, sin importar la hora: un equipo que
// vence hoy da 0 aunque ya haya pasado la hora de su fecha (antes daba -1).
const inicioDelDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const diasEntre = (desde, hasta) => Math.round((inicioDelDia(hasta) - inicioDelDia(desde)) / MS_POR_DIA);

function toDate(value) {
  return diaDeTimestamp(value);
}

// Devuelve null si el equipo no aplica o no tiene fecha base para calcular.
export function getMaintenanceInfo(item, now = new Date()) {
  if (!aplicaMantenimiento(item)) return null;

  const baseDate = toDate(item.ultimoMantenimiento) ?? toDate(item.fechaIngreso) ?? toDate(item.createdAt);
  if (!baseDate) return null;

  const frecuenciaMeses = item.frecuenciaMantenimientoMeses ?? FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT;

  const proximaFecha = new Date(baseDate);
  proximaFecha.setMonth(proximaFecha.getMonth() + frecuenciaMeses);

  const diasRestantes = diasEntre(now, proximaFecha);

  let urgencia;
  if (diasRestantes < 0) urgencia = 'vencido';
  else if (diasRestantes <= 7) urgencia = 'esta-semana';
  else if (diasRestantes <= 30) urgencia = 'este-mes';
  else urgencia = 'proximo';

  return { proximaFecha, diasRestantes, urgencia, frecuenciaMeses, ultimaFecha: baseDate };
}

// Agrupa los equipos aplicables por nivel de urgencia, ordenados por fecha más próxima primero.
export function groupMaintenanceByUrgency(items, now = new Date()) {
  const conInfo = items
    .map(item => ({ item, info: getMaintenanceInfo(item, now) }))
    .filter(({ info }) => info !== null)
    .sort((a, b) => a.info.proximaFecha - b.info.proximaFecha);

  return GRUPOS_URGENCIA
    .map(grupo => ({ ...grupo, rows: conInfo.filter(({ info }) => info.urgencia === grupo.key) }))
    .filter(grupo => grupo.rows.length > 0);
}

// Los N mantenimientos más urgentes (vencidos primero), para mostrar un
// adelanto en el dashboard sin tener que entrar a la pantalla completa.
export function getUpcomingMaintenance(items, limit = 5, now = new Date()) {
  return items
    .map(item => ({ item, info: getMaintenanceInfo(item, now) }))
    .filter(({ info }) => info !== null)
    .sort((a, b) => a.info.proximaFecha - b.info.proximaFecha)
    .slice(0, limit);
}

export function countOverdueMaintenance(items, now = new Date()) {
  return items.reduce((count, item) => {
    const info = getMaintenanceInfo(item, now);
    return info?.urgencia === 'vencido' ? count + 1 : count;
  }, 0);
}

// Resumen de vencidos para el dashboard: cuántos son y cuántos días lleva el peor.
export function summarizeOverdue(items, now = new Date()) {
  let vencidos = 0;
  let masAntiguoDias = 0;
  items.forEach(item => {
    const info = getMaintenanceInfo(item, now);
    if (info?.urgencia === 'vencido') {
      vencidos++;
      masAntiguoDias = Math.max(masAntiguoDias, -info.diasRestantes);
    }
  });
  return { vencidos, masAntiguoDias };
}

// Próximo mantenimiento después de registrar uno con fecha `fechaIso` (AAAA-MM-DD).
// Si el equipo ya tenía uno más reciente, ese manda (el registro no lo mueve atrás).
export function proximoTrasRegistrar(item, fechaIso) {
  const [y, m, d] = fechaIso.split('-').map(Number);
  const nueva = new Date(y, m - 1, d, 12);
  const previa = toDate(item?.ultimoMantenimiento);
  const base = previa && previa > nueva ? previa : nueva;
  const proxima = new Date(base);
  proxima.setMonth(proxima.getMonth() + (item?.frecuenciaMantenimientoMeses ?? FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT));
  return proxima;
}
