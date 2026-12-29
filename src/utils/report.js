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

// El día en que se hizo el trabajo: manda sobre el día en que se registró (igual que en el cronograma).
export const fechaDelTrabajo = (e) => [e.fecha, e.fechaBaja, e.timestamp].find(f => f?.toMillis);

// Los movimientos hechos entre dos fechas, del más reciente al más antiguo.
export const delPeriodo = (entradas, desde, hasta) => entradas
  .filter(e => { const f = fechaDelTrabajo(e)?.toMillis?.(); return f >= desde && f <= hasta; })
  .sort((a, b) => fechaDelTrabajo(b).toMillis() - fechaDelTrabajo(a).toMillis() || b.timestamp.toMillis() - a.timestamp.toMillis());

const UN_DIA = 86_400_000;

// Junta los movimientos de equipos y puestos en un rango de fechas, desde
// dos fuentes: la subcolección `historial` (consulta collectionGroup: trae la de los
// equipos y la de los puestos) y el historial legado embebido + la entrada de creación
// sintética de cada equipo (ya cargados en `items`). Ver useInventory.js para el porqué.
export async function gatherPeriodEntries(db, { items, puestos = [] }, startDateStr, endDateStr) {
  const start = Timestamp.fromDate(new Date(`${startDateStr}T00:00:00`));
  const end   = Timestamp.fromDate(new Date(`${endDateStr}T23:59:59`));

  const itemsById = new Map(items.map(i => [i.id, i]));
  const puestosById = new Map(puestos.map(p => [p.id, p]));
  const nombrePuesto = (p) => (p ? `${p.nombre}${p.eliminado ? ' (eliminado)' : ''}` : '(puesto eliminado)');
  const entries = [];

  const snap = await getDocs(query(
    collectionGroup(db, 'historial'),
    // Un trabajo se registra ese día o después, nunca antes: se lee desde el inicio del periodo hasta hoy
    // y se separa por la fecha del trabajo (así no hace falta otro índice)
    where('timestamp', '>=', Timestamp.fromMillis(start.toMillis() - UN_DIA)),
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
      puestoNombre: dePuesto ? nombrePuesto(puestosById.get(duenio.id)) : undefined,
    });
  });

  items.forEach(item => {
    const suyo = { equipoId: item.id, deEquipo: true, equipoNombre: item.nombre, equipoInv: item.numeroInventario };
    (item.history ?? []).filter(h => h.timestamp).forEach(h => entries.push({ ...h, ...suyo }));
    if (item.createdAt) entries.push({ ...suyo, timestamp: item.createdAt, user: item.addedByEmail ?? '—', action: 'Equipo creado en el inventario.' });
  });

  return delPeriodo(unirGemelos(entries), start.toMillis(), end.toMillis());
}
