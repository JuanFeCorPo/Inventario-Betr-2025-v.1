import { textoAnulado } from './historial';
import { formatFecha } from './format';
import { TIPOS_EVENTO } from './puestos';
import { collectionGroup, query, where, getDocs, Timestamp } from 'firebase/firestore';

// Una acción sobre un equipo en un puesto se escribe en las dos hojas casi al mismo tiempo:
// en el reporte es un solo movimiento, con el puesto al lado.
const GEMELOS_MS = 5000;
export const unirGemelos = (entradas) => {
  const deEquipos = new Map();
  entradas.filter(e => e.deEquipo).forEach(e => deEquipos.set(e.equipoId, [...(deEquipos.get(e.equipoId) ?? []), e]));
  return entradas.filter(e => {
    if (e.deEquipo || !e.equipoId) return true;
    const gemela = (deEquipos.get(e.equipoId) ?? []).find(x => (e.registroId && x.registroId
      ? x.registroId === e.registroId
      : x.user === e.user && Math.abs(x.timestamp.toMillis() - e.timestamp.toMillis()) < GEMELOS_MS));
    if (!gemela) return true;
    const nombres = (gemela.puestoNombre ?? '').split(' / ').filter(Boolean);
    if (!nombres.includes(e.puestoNombre)) gemela.puestoNombre = [...nombres, e.puestoNombre].join(' / ');
    return false;
  });
};

// Junta los movimientos de equipos y puestos en un rango de fechas, desde
// dos fuentes: la subcolección `historial` (consulta collectionGroup: trae la de los
// equipos y la de los puestos) y el historial legado embebido + la entrada de creación
// sintética de cada equipo (ya cargados en `items`). Ver useInventory.js para el porqué.
export async function gatherPeriodEntries(db, { items, puestos = [] }, startDateStr, endDateStr) {
  const start = Timestamp.fromDate(new Date(`${startDateStr}T00:00:00`));
  const end   = Timestamp.fromDate(new Date(`${endDateStr}T23:59:59`));

  const itemsById = new Map(items.map(i => [i.id, i]));
  const puestosById = new Map(puestos.map(p => [p.id, p]));
  const entries = [];

  const snap = await getDocs(query(
    collectionGroup(db, 'historial'),
    where('timestamp', '>=', start),
    where('timestamp', '<=', end),
  ));
  snap.docs.forEach(d => {
    const duenio = d.ref.parent.parent;
    const dePuesto = duenio.parent.id === 'puestos';
    const h = d.data();
    const equipoId = dePuesto ? h.equipoId : duenio.id;
    const equipo = itemsById.get(equipoId);
    const texto = h.action ?? [TIPOS_EVENTO[h.tipo]?.label, h.descripcion].filter(Boolean).join(': ');
    entries.push({
      ...h, equipoId, deEquipo: !dePuesto,
      action: h.anulado ? `${texto}\n${textoAnulado(h, formatFecha)}` : texto,
      equipoNombre: equipo?.nombre, equipoInv: equipo?.numeroInventario,
      puestoNombre: dePuesto ? puestosById.get(duenio.id)?.nombre ?? '(puesto eliminado)' : undefined,
    });
  });

  items.forEach(item => {
    const suyo = { equipoId: item.id, deEquipo: true, equipoNombre: item.nombre, equipoInv: item.numeroInventario };
    const enRango = (ts) => ts && ts.toMillis() >= start.toMillis() && ts.toMillis() <= end.toMillis();
    (item.history ?? []).filter(h => enRango(h.timestamp)).forEach(h => entries.push({ ...h, ...suyo }));
    if (enRango(item.createdAt)) entries.push({ ...suyo, timestamp: item.createdAt, user: item.addedByEmail ?? '—', action: 'Equipo creado en el inventario.' });
  });

  return unirGemelos(entries);
}
