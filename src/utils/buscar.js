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

// Sin tildes ni signos: "optimizacion 1" es "Optimización #1"
const llano = (s) => plano(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Buscador global: [{ tipo, titulo, resultados: [{ id, titulo, detalle, … }], total }], solo grupos con algo.
// Primero el grupo que se nombró: el puesto que se llama así, o el código exacto de un equipo o un ticket (Enter abre el primero).
// Si no, tickets, puestos y equipos: buscar a una persona lleva antes a su hoja de vida que a sus equipos.
export const buscarTodo = (term, { items = [], puestos = [], tickets = [] }, limite = 6) => {
  if (!plano(term).trim()) return [];
  const porId = new Map(puestos.map(p => [p.id, p]));
  const exacto = llano(term);
  const grupo = (tipo, titulo, todos, nombrado) => ({ tipo, titulo, total: todos.length, resultados: todos.slice(0, limite), nombrado: !!nombrado });
  const natural = (a, b) => a.titulo.localeCompare(b.titulo, 'es', { numeric: true });
  // Un puesto cuyo nombre empieza por lo buscado va antes que otro que solo coincide por su equipo de trabajo
  const rangoPuesto = (p) => { const n = llano(p.nombre); return n === exacto ? 0 : n.startsWith(exacto) ? 1 : n.includes(exacto) ? 2 : coincide(term, [p.nombre]) ? 3 : 4; };
  const equipos = items
    .filter(i => coincide(term, camposEquipo(i, porId.get(i.puestoId))))
    .map(i => ({
      id: i.id, titulo: i.nombre ?? '', codigo: i.numeroInventario ?? '', estado: i.estado,
      detalle: porId.get(i.puestoId)?.nombre ?? i.personaEncargada ?? '',
      // Lo que coincide por el propio equipo va antes que lo que coincide por su puesto
      rango: exacto && [i.numeroInventario, i.numeroSerial].some(x => llano(x) === exacto) ? 0 : coincide(term, camposEquipo(i)) ? 1 : 2,
    }))
    .sort((a, b) => a.rango - b.rango || natural(a, b));
  const deTickets = ordenarTickets(tickets.filter(t => coincide(term, camposTicket(t))));
  const dePuestos = puestos.filter(p => coincide(term, camposPuesto(p)))
    .map(p => ({ id: p.id, titulo: p.nombre, detalle: nombresPersonas(p.personas) || 'Sin persona asignada', archivado: !!p.archivado, rango: rangoPuesto(p) }))
    .sort((a, b) => a.rango - b.rango || natural(a, b));
  return [
    grupo('ticket', 'Tickets', deTickets.map(t => ({ id: t.id, titulo: tituloTicket(t), detalle: [t.creadoPor?.nombre, t.puestoNombre].filter(Boolean).join(' · '), codigo: t.codigo, resuelto: t.estado === 'resuelto' })), deTickets.some(t => exacto && llano(t.codigo) === exacto)),
    grupo('puesto', 'Puestos', dePuestos, exacto && dePuestos[0]?.rango <= 1),
    grupo('equipo', 'Equipos', equipos, equipos[0]?.rango === 0),
  ].filter(g => g.total > 0).sort((a, b) => b.nombrado - a.nombrado);
};
