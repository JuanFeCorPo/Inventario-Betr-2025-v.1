// ─────────────────────────────────────────────
//  src/utils/maintenance.js
//  Mantenimiento preventivo (portátiles, CPU, servidores y NAS).
//  Manda el cronograma (F-MAN-01): vence al terminar el mes programado sin
//  ejecutarse. La frecuencia en meses solo cuenta en un año sin mes programado.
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

export const MES_PROGRAMADO = 6; // junio: NOTA 1 del F-MAN-01, si no se programó otra cosa

export const esComputador = (i) => CATEGORIAS_CON_MANTENIMIENTO.includes(i?.categoria);
// Servidores y NAS van en el formato aunque su categoría sea otra
export const esServidor = (i) => /\b(servidor|nas)\b/i.test(i?.nombre ?? '');
export const vaEnCronograma = (i) => esComputador(i) || esServidor(i);

// Fuera de Servicio se excluye igual que De Baja: mientras el equipo está
// dañado y no se le va a hacer mantenimiento (ej. falla de board), no tiene
// sentido seguir avisando — vuelve a aparecer solo si su estado cambia.
// `sinMantenimiento` es la exclusión manual (equipos en backup sin uso),
// independiente del estado — se marca desde el formulario del equipo.
export function aplicaMantenimiento(item) {
  return vaEnCronograma(item)
    && item?.sinMantenimiento !== true
    && item?.estado !== 'De Baja'
    && item?.estado !== 'Fuera de Servicio';
}

// Quedaron "sin mantenimiento" al archivar su puesto y ya no están en uno archivado: nadie los está pidiendo.
export const olvidadosPorArchivo = (items, archivados) => {
  const ids = new Set(archivados.map(p => p.id));
  return items.filter(i => i.sinMantenimientoPorArchivo && i.sinMantenimiento === true && i.estado !== 'De Baja' && !ids.has(i.puestoId));
};

// Días de calendario entre dos fechas, sin importar la hora: un equipo que
// vence hoy da 0 aunque ya haya pasado la hora de su fecha (antes daba -1).
const inicioDelDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const diasEntre = (desde, hasta) => Math.round((inicioDelDia(hasta) - inicioDelDia(desde)) / MS_POR_DIA);

function toDate(value) {
  return diaDeTimestamp(value);
}

// ── Meses programados ──
export const planPorDefecto = (item, anio) => {
  if (!aplicaMantenimiento(item)) return [];
  const ingreso = toDate(item.fechaIngreso) ?? toDate(item.createdAt);
  return ingreso && ingreso >= new Date(anio, MES_PROGRAMADO, 1) ? [] : [MES_PROGRAMADO]; // llegó después de junio
};
export const planDe = (item, anio) => item?.cronograma?.[anio]?.plan ?? planPorDefecto(item, anio);

// Meses del plan de un año que siguen sin hacerse, si el último mantenimiento de ese año fue en
// `ultimoMes` (0 = ninguno). Un mantenimiento cubre lo programado hasta su mes; si se hizo antes
// de tiempo, cubre el primero que venía.
export const mesesSinHacer = (plan, ultimoMes) => {
  const meses = [...plan].sort((a, b) => a - b);
  if (!ultimoMes) return meses;
  return meses.some(m => m <= ultimoMes) ? meses.filter(m => m > ultimoMes) : meses.slice(1);
};

const finDeMes = (anio, mes) => new Date(anio, mes, 0, 12);

// Fecha en que vence el próximo: el fin del primer mes programado sin hacer (desde el año pasado,
// para no olvidar lo que quedó pendiente). En un año sin mes programado, la última fecha + la frecuencia.
const proximoVencimiento = (item, ultimo, ingreso, frecuenciaMeses, now) => {
  const base = ultimo ?? ingreso;
  let porFrecuencia = null;
  if (base) { porFrecuencia = new Date(base); porFrecuencia.setMonth(porFrecuencia.getMonth() + frecuenciaMeses); }
  const anioUltimo = ultimo?.getFullYear() ?? 0;
  const desde = Math.max(now.getFullYear() - 1, anioUltimo, ingreso?.getFullYear() ?? 0);
  for (let anio = desde; anio <= Math.max(desde, now.getFullYear()) + 2; anio++) {
    const plan = planDe(item, anio);
    if (plan.length) {
      const mes = mesesSinHacer(plan, anio === anioUltimo ? ultimo.getMonth() + 1 : 0)
        .find(m => !ingreso || finDeMes(anio, m) >= ingreso);
      if (mes) return { proximaFecha: finDeMes(anio, mes), programado: true };
    } else if (porFrecuencia && porFrecuencia.getFullYear() <= anio) return { proximaFecha: porFrecuencia, programado: false };
  }
  return porFrecuencia ? { proximaFecha: porFrecuencia, programado: false } : null;
};

// Devuelve null si el equipo no aplica. `programado`: la fecha sale del cronograma (no de la frecuencia).
export function getMaintenanceInfo(item, now = new Date()) {
  if (!aplicaMantenimiento(item)) return null;

  const ultimo = toDate(item.ultimoMantenimiento);
  const ingreso = toDate(item.fechaIngreso) ?? toDate(item.createdAt);
  const frecuenciaMeses = item.frecuenciaMantenimientoMeses ?? FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT;
  const vence = proximoVencimiento(item, ultimo, ingreso, frecuenciaMeses, now);
  if (!vence) return null;
  const { proximaFecha, programado } = vence;

  const diasRestantes = diasEntre(now, proximaFecha);

  let urgencia;
  if (diasRestantes < 0) urgencia = 'vencido';
  else if (diasRestantes <= 7) urgencia = 'esta-semana';
  else if (diasRestantes <= 30) urgencia = 'este-mes';
  else urgencia = 'proximo';

  return { proximaFecha, diasRestantes, urgencia, programado, frecuenciaMeses, ultimaFecha: ultimo ?? ingreso };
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
export function proximoTrasRegistrar(item, fechaIso, now = new Date()) {
  const [y, m, d] = fechaIso.split('-').map(Number);
  const nueva = new Date(y, m - 1, d, 12);
  const previa = toDate(item?.ultimoMantenimiento);
  const base = previa && previa > nueva ? previa : nueva;
  return getMaintenanceInfo({ ...item, ultimoMantenimiento: { toDate: () => base } }, now)?.proximaFecha ?? null;
}
