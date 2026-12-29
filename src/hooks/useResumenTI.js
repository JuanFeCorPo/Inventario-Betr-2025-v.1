// ─────────────────────────────────────────────
//  Lo que pide atención en toda la app (para el encabezado y la campana):
//  solicitudes, puestos con pendientes, mantenimientos vencidos y alertas del
//  inventario. Firestore comparte las suscripciones iguales entre pantallas.
// ─────────────────────────────────────────────

import { useMemo } from 'react';
import useInventory from './useInventory';
import usePuestos from './usePuestos';
import useDismissedAlerts from './useDismissedAlerts';
import { useTicketsPendientes } from './useTickets';
import useUsuarios from './useUsuarios';
import { computeAlerts } from '../utils/alerts';
import { isAlertDismissed } from '../utils/dismissedAlerts';
import { countOverdueMaintenance } from '../utils/maintenance';
import { pendientesTI, meLoAsignaron, tituloTicket } from '../utils/tickets';
import { equiposDelPuesto, resumenPuesto } from '../utils/puestos';

const useResumenTI = (db, user) => {
  const { items, loading: cargandoItems } = useInventory(db, user);
  const { puestos, archivados } = usePuestos(db, user);
  const { tickets, loading: cargandoTickets } = useTicketsPendientes(db);
  // Para saber si quien lleva un ticket sigue atendiendo
  const esAdmin = user?.role === 'Administrador';
  const usuarios = useUsuarios(db, esAdmin);
  const cargandoAvisos = cargandoTickets || (esAdmin && !usuarios);
  const { dismissedMap, dismissAlert, mostrarAlerta } = useDismissedAlerts(db, user);

  return useMemo(() => {
    const uid = user?.uid;
    const solicitudes = pendientesTI(tickets, undefined, usuarios);
    const mios = tickets.filter(t => meLoAsignaron(t, uid));
    const bloquean = solicitudes.filter(t => t.urgencia === 'bloquea').length;
    const puestosPendientes = puestos.filter(p => resumenPuesto(p, equiposDelPuesto(items, p.id)).pendiente).length;
    const avisoTickets = solicitudes.length ? [{
      id: 'solicitudes-pendientes', tipo: 'solicitudes', noDescartable: true, navigateTo: 'solicitudes',
      severity: bloquean ? 'high' : 'medium',
      message: bloquean
        ? `${bloquean} ${bloquean === 1 ? 'persona no puede' : 'personas no pueden'} trabajar · ${solicitudes.length} ticket${solicitudes.length === 1 ? '' : 's'} sin atender`
        : `${solicitudes.length} ticket${solicitudes.length === 1 ? '' : 's'} sin atender`,
    }] : [];
    const avisoMios = mios.length ? [{
      id: 'tickets-asignados', tipo: 'solicitudes', noDescartable: true, navigateTo: 'solicitudes',
      params: mios.length === 1 ? { ticketId: mios[0].id } : { ver: 'mios' },
      severity: mios.some(t => t.urgencia === 'bloquea') ? 'high' : 'medium',
      message: mios.length === 1 ? `Te asignaron un ticket: ${tituloTicket(mios[0])}` : `Te asignaron ${mios.length} tickets`,
    }] : [];
    const porRevisar = pendientesTI(tickets, uid, usuarios);
    const alerts = [...avisoMios, ...avisoTickets, ...computeAlerts(items).filter(a => !isAlertDismissed(dismissedMap, a))];
    return {
      // Lo que recorre el buscador global (los tickets, solo los abiertos)
      datos: { items, puestos: [...puestos, ...archivados], tickets }, cargandoItems,
      alerts, dismissAlert, mostrarAlerta, ticketsPendientes: porRevisar, cargandoTickets: cargandoAvisos, usuarios,
      conteos: { solicitudes: porRevisar.length, puestos: puestosPendientes, mantenimientos: countOverdueMaintenance(items) },
    };
  }, [items, cargandoItems, puestos, archivados, tickets, cargandoAvisos, usuarios, dismissedMap, dismissAlert, mostrarAlerta, user?.uid]);
};

export default useResumenTI;
