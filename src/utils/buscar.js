// ─────────────────────────────────────────────
//  Búsqueda de toda la app: sin tildes ni mayúsculas y por palabras sueltas,
//  en cualquier orden ("hp portatil" encuentra "Portátil HP 240 G8").
// ─────────────────────────────────────────────

import { plano, coincide } from './texto';
import { grupoDe, nombresPersonas } from './puestos';
import { tituloTicket, ordenarTickets } from './tickets';

export { plano, coincide };

// Todo por lo que se puede encontrar un equipo: sus datos, su puesto y las personas del puesto.
export const camposEquipo = (item, puesto = null) => [
  item.nombre, item.numeroInventario, item.numeroSerial, item.cargador, item.personaEncargada, item.categoria,
  puesto?.nombre, ...camposPersonas(puesto),
];
const camposPersonas = (puesto) => (puesto?.personas ?? []).flatMap(p => [p.nombre, p.correo]);
export const camposPuesto = (p) => [p.nombre, grupoDe(p).nombre, p.area, p.archivadoPersonas, ...camposPersonas(p)];
export const camposTicket = (t) => [
  t.codigo, tituloTicket(t), t.descripcion, t.creadoPor?.nombre, t.creadoPor?.email, t.puestoNombre, t.equipoNombre, t.equipoCodigo,
];

// Buscador global: [{ tipo, titulo, resultados: [{ id, titulo, detalle, … }], total }], solo grupos con algo.
// Un puesto sale antes que sus equipos: buscar a una persona lleva primero a su hoja de vida.
export const buscarTodo = (term, { items = [], puestos = [], tickets = [] }, limite = 6) => {
  if (!plano(term).trim()) return [];
  const porId = new Map(puestos.map(p => [p.id, p]));
  const exacto = plano(term).trim();
  const grupo = (tipo, titulo, todos) => ({ tipo, titulo, total: todos.length, resultados: todos.slice(0, limite) });
  const natural = (a, b) => a.titulo.localeCompare(b.titulo, 'es', { numeric: true });
  // Un puesto cuyo nombre empieza por lo buscado va antes que otro que solo coincide por su equipo de trabajo
  const rangoPuesto = (p) => { const n = plano(p.nombre); return n.startsWith(exacto) ? 0 : n.includes(exacto) ? 1 : coincide(term, [p.nombre]) ? 2 : 3; };
  const equipos = items
    .filter(i => coincide(term, camposEquipo(i, porId.get(i.puestoId))))
    .map(i => ({
      id: i.id, titulo: i.nombre ?? '', codigo: i.numeroInventario ?? '', estado: i.estado,
      detalle: porId.get(i.puestoId)?.nombre ?? i.personaEncargada ?? '',
      // Lo que coincide por el propio equipo va antes que lo que coincide por su puesto
      rango: plano(i.numeroInventario) === exacto ? 0 : coincide(term, camposEquipo(i)) ? 1 : 2,
    }))
    .sort((a, b) => a.rango - b.rango || natural(a, b));
  return [
    grupo('ticket', 'Tickets', ordenarTickets(tickets.filter(t => coincide(term, camposTicket(t))))
      .map(t => ({ id: t.id, titulo: tituloTicket(t), detalle: [t.creadoPor?.nombre, t.puestoNombre].filter(Boolean).join(' · '), codigo: t.codigo, resuelto: t.estado === 'resuelto' }))),
    grupo('puesto', 'Puestos', puestos.filter(p => coincide(term, camposPuesto(p)))
      .map(p => ({ id: p.id, titulo: p.nombre, detalle: nombresPersonas(p.personas) || 'Sin persona asignada', archivado: !!p.archivado, rango: rangoPuesto(p) }))
      .sort((a, b) => a.rango - b.rango || natural(a, b))),
    grupo('equipo', 'Equipos', equipos),
  ].filter(g => g.total > 0);
};
