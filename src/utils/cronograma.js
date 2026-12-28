// ─────────────────────────────────────────────
//  Cronograma anual de mantenimiento (formato F-MAN-01).
//  Una fila por computador con dos renglones: P (programado, "MC") y E (ejecutado).
//  Lo ejecutado NO se llena aparte: sale de los preventivos registrados en los
//  puestos y en los equipos. En el equipo solo se guarda `cronograma[año].plan`,
//  los meses programados, y solo si se cambiaron (si no, junio).
//  Lógica pura; los meses van de 1 a 12.
// ─────────────────────────────────────────────

import { CATEGORIAS_CON_MANTENIMIENTO } from '../config/constants';
import { agruparPuestos } from './puestos';
import { aplicaMantenimiento } from './maintenance';
import { diaDeTimestamp } from './format';
import { coincide } from './texto';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const MES_PROGRAMADO = 6; // junio: ver NOTA 1 del formato
export const PRIMER_ANIO = 2024;

const esComputador = (i) => CATEGORIAS_CON_MANTENIMIENTO.includes(i?.categoria);
// Servidores y NAS van en el formato aunque su categoría sea otra
const esServidor = (i) => /\b(servidor|nas)\b/i.test(i?.nombre ?? '');
const vaEnCronograma = (i) => esComputador(i) || esServidor(i);
const natural = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });

// Equipos que pueden salir en el año (los De Baja, solo si tuvieron algo ese año: ver filasCronograma).
export const candidatosCronograma = (items, anio) => items.filter(i => {
  if (!vaEnCronograma(i)) return false;
  if (i.estado !== 'De Baja') return true;
  return [i.fecha_baja, i.ultimoMantenimiento].some(f => (diaDeTimestamp(f)?.getFullYear() ?? 0) >= anio);
});

export const planPorDefecto = (item, anio) => {
  // aplicaMantenimiento mira la categoría: un servidor cuenta como CPU
  if (!vaEnCronograma(item) || !aplicaMantenimiento({ ...item, categoria: 'CPU' })) return [];
  const ingreso = diaDeTimestamp(item.fechaIngreso) ?? diaDeTimestamp(item.createdAt);
  return ingreso && ingreso >= new Date(anio, MES_PROGRAMADO, 1) ? [] : [MES_PROGRAMADO]; // llegó después de junio
};
export const planDe = (item, anio) => item?.cronograma?.[anio]?.plan ?? planPorDefecto(item, anio);

// Un mantenimiento del puesto se guarda también en el equipo: se cuenta una vez por día.
// `deEquipos` y `dePuestos`: Map(id → registros de historial de tipo preventivo).
export const eventosPorEquipo = (items, deEquipos, dePuestos) => {
  const m = new Map();
  const agregar = (id, h) => {
    const fecha = diaDeTimestamp(h.fecha) ?? diaDeTimestamp(h.timestamp);
    if (!id || !fecha) return;
    if (!m.has(id)) m.set(id, new Map());
    const dia = fecha.toDateString();
    const descripcion = String(h.descripcion ?? '').trim();
    if (!m.get(id).get(dia)?.descripcion) m.get(id).set(dia, { fecha, descripcion });
  };
  deEquipos.forEach((lista, id) => lista.forEach(h => agregar(id, h)));
  const principal = new Map(items.filter(i => i.puestoId && esComputador(i)).map(i => [i.puestoId, i.id]));
  dePuestos.forEach((lista, puestoId) => lista.forEach(h => agregar(h.equipoId ?? principal.get(puestoId), h)));
  // Registros anteriores al historial con campos: al menos el último mantenimiento
  items.forEach(i => { if (esComputador(i) && i.ultimoMantenimiento) agregar(i.id, { fecha: i.ultimoMantenimiento }); });
  return new Map([...m].map(([id, dias]) => [id, [...dias.values()].sort((a, b) => a.fecha - b.fecha)]));
};

// Map(mes → [descripciones]) de lo ejecutado en el año.
export const hechosDe = (eventos = [], anio) => {
  const m = new Map();
  eventos.filter(e => e.fecha.getFullYear() === anio).forEach(e => {
    const mes = e.fecha.getMonth() + 1;
    const lista = m.get(mes) ?? m.set(mes, []).get(mes);
    if (e.descripcion && !lista.includes(e.descripcion)) lista.push(e.descripcion);
  });
  return new Map([...m].sort((a, b) => a[0] - b[0]));
};

// Filas del cronograma en el orden del formato: puestos por equipo de trabajo, equipos
// sin puesto, servidores, backup, fuera de servicio y dados de baja en el año.
export const filasCronograma = ({ items, puestos, eventos, anio }) => {
  const orden = new Map(agruparPuestos(puestos.filter(p => !p.archivado)).flatMap(a => a.grupos.flatMap(g => g.puestos)).map((p, i) => [p.id, i]));
  const porId = new Map(puestos.map(p => [p.id, p]));
  const candidatos = candidatosCronograma(items, anio);
  const enPuesto = new Map();
  candidatos.forEach(i => { if (i.puestoId) enPuesto.set(i.puestoId, (enPuesto.get(i.puestoId) ?? 0) + 1); });

  const filas = candidatos.map(item => {
    const puesto = orden.has(item.puestoId) ? porId.get(item.puestoId) : null;
    const propio = String(item.nombre ?? '').trim();
    const encargado = String(item.personaEncargada ?? '').trim();
    let nombre, rango;
    if (item.estado === 'De Baja') { nombre = `${propio} - De baja`; rango = 5; }
    else if (item.estado === 'Fuera de Servicio') { nombre = `${propio} - Fuera de servicio`; rango = 4; }
    else if (puesto) {
      rango = 0;
      nombre = enPuesto.get(puesto.id) > 1 ? `${puesto.nombre} - ${propio}`
        : item.categoria === 'Laptops' && !/port[aá]til/i.test(puesto.nombre) ? `${puesto.nombre} - Portátil` : puesto.nombre;
    } else if (esServidor(item)) { nombre = propio; rango = 2; }
    else if (encargado && !/^betrmedia$/i.test(encargado)) { nombre = `${encargado} - ${propio}`; rango = 1; }
    else { nombre = `${propio} - Backup`; rango = 3; }
    const hechos = hechosDe(eventos.get(item.id), anio);
    return {
      item, puesto, nombre, rango, orden: rango === 0 ? orden.get(puesto.id) : 0,
      codigo: String(item.numeroInventario ?? '').trim(),
      plan: planDe(item, anio), hechos,
      observaciones: [...hechos].filter(([, t]) => t.length).map(([mes, t]) => ({ mes, texto: t.join(' · ').replace(/\s*\n\s*/g, ' ') })),
    };
  }).filter(f => f.rango !== 5 || f.hechos.size > 0);
  return filas
    .sort((a, b) => a.rango - b.rango || a.orden - b.orden || natural(a.nombre, b.nombre) || natural(a.codigo, b.codigo))
    .map((f, i) => ({ ...f, n: i + 1 }));
};

export const leFalta = (f) => f.plan.length > 0 && f.hechos.size === 0;
export const resumenCronograma = (filas) => ({
  programados: filas.filter(f => f.plan.length > 0).length,
  ejecutados: filas.filter(f => f.hechos.size > 0).length,
  faltan: filas.filter(leFalta).length,
});
export const buscarFilas = (filas, term) =>
  filas.filter(f => coincide(term, [f.codigo, f.nombre, f.item.nombre, ...(f.puesto?.personas ?? []).map(p => p.nombre)]));

export const alternarMes = (plan, mes) => (plan.includes(mes) ? plan.filter(m => m !== mes) : [...plan, mes].sort((a, b) => a - b));

// Fecha que se propone al registrar tocando un mes: hoy, o el día 1 si es un mes que ya pasó.
export const fechaSugerida = (anio, mes, hoy = new Date()) => {
  if (anio === hoy.getFullYear() && mes === hoy.getMonth() + 1) return null;
  return `${anio}-${String(mes).padStart(2, '0')}-01`;
};
export const mesFuturo = (anio, mes, hoy = new Date()) => new Date(anio, mes - 1, 1) > hoy;
