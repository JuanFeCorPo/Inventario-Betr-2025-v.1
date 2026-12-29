import { countOverdueMaintenance } from './maintenance';

const STALE_DAYS_THRESHOLD  = 30;
const MANY_OOS_THRESHOLD    = 3;

// ── ¿Hace cuántos días está el equipo en su estado actual? ──
// `estadoDesde` (se guarda al cambiar de estado) manda; el historial embebido
// de equipos antiguos y la fecha de creación quedan como respaldo para los
// equipos que aún no cambian de estado desde que existe ese campo.
function daysInCurrentState(item) {
  if (item.estadoDesde?.toDate) {
    return Math.floor((Date.now() - item.estadoDesde.toDate().getTime()) / 86_400_000);
  }
  const history = item.history ?? [];
  const relevant = history
    .filter(h => h.changes?.some(c => c.field === 'estado' && c.to === item.estado))
    .sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());

  const since = relevant[0]?.timestamp?.toDate() ?? item.createdAt?.toDate();
  if (!since) return null;
  return Math.floor((Date.now() - since.getTime()) / 86_400_000);
}

// ── Calcula las alertas activas a partir del inventario actual ──
export function computeAlerts(items) {
  const alerts = [];

  // 1) Categorías con muchos equipos fuera de servicio
  const byCategoria = {};
  items.forEach(i => {
    if (i.estado === 'Fuera de Servicio') {
      byCategoria[i.categoria] = (byCategoria[i.categoria] ?? 0) + 1;
    }
  });
  Object.entries(byCategoria).forEach(([categoria, count]) => {
    if (count >= MANY_OOS_THRESHOLD) {
      alerts.push({
        id: `oos-${categoria}`, cantidad: count,
        severity: 'high',
        message: `${categoria}: ${count} equipos fuera de servicio.`,
        filterCategory: categoria,
        filterStatus: 'Fuera de Servicio',
      });
    }
  });

  // 2) Equipos estancados (mucho tiempo en Mantenimiento / Fuera de Servicio)
  const stale = items
    .filter(i => ['En Mantenimiento', 'Fuera de Servicio'].includes(i.estado))
    .map(i => ({ item: i, days: daysInCurrentState(i) }))
    .filter(x => x.days !== null && x.days >= STALE_DAYS_THRESHOLD);

  if (stale.length > 0) {
    alerts.push({
      id: 'stale-items', cantidad: stale.length,
      severity: 'medium',
      message: `${stale.length} equipo${stale.length !== 1 ? 's llevan' : ' lleva'} más de ${STALE_DAYS_THRESHOLD} días en mantenimiento o fuera de servicio.`,
      filterCategory: 'Todos',
      filterStatus: 'Detenidos', // En Mantenimiento + Fuera de Servicio (ver InventoryDashboard)
    });
  }

  // 3) Mantenimientos preventivos vencidos (Laptops / CPU)
  const overdueMaintenance = countOverdueMaintenance(items);
  if (overdueMaintenance > 0) {
    alerts.push({
      id: 'maintenance-overdue', cantidad: overdueMaintenance,
      severity: 'high',
      message: `${overdueMaintenance} equipo${overdueMaintenance !== 1 ? 's tienen' : ' tiene'} mantenimiento preventivo vencido.`,
      navigateTo: 'maintenance',
    });
  }

  // 4) Equipos "En Uso" sin persona a cargo asignada (dato incompleto que
  // dificulta saber a quién reclamar el equipo). No aplica a "Disponible":
  // ahí es normal que todavía no haya un responsable.
  const sinResponsable = items.filter(i => i.estado === 'En Uso' && !i.personaEncargada?.trim()).length;
  if (sinResponsable > 0) {
    alerts.push({
      id: 'unassigned-in-use', cantidad: sinResponsable,
      severity: 'medium',
      message: `${sinResponsable} equipo${sinResponsable !== 1 ? 's' : ''} en uso sin persona a cargo asignada.`,
      filterCategory: 'Todos',
      filterStatus: 'Sin persona', // En Uso y sin encargado (ver InventoryDashboard)
    });
  }

  return alerts;
}
