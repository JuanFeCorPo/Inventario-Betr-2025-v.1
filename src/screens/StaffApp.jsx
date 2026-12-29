// ─────────────────────────────────────────────
//  App del personal de T.I. (Administrador / Auxiliar / Lector): el marco con pestañas
//  y la pantalla de cada una. Cada vista tiene su dirección (utils/rutas.js):
//  una solicitud, la hoja de vida de un puesto, un filtro del inventario.
// ─────────────────────────────────────────────

import { useCallback, useMemo, useState } from 'react';
import AppShell from '../components/shell/AppShell';
import useResumenTI from '../hooks/useResumenTI';
import useAvisosRespuesta from '../hooks/useAvisosRespuesta';
import useNavegacion from '../hooks/useNavegacion';
import { useTicketsTodos } from '../hooks/useTickets';
import { tituloDe } from '../utils/rutas';
import { tituloPestanaTI, avisoParaTI } from '../utils/tickets';
import InventoryDashboard from './InventoryDashboard';
import UsersScreen from './UsersScreen';
import MaintenanceScreen from './MaintenanceScreen';
import SolicitudesScreen from './SolicitudesScreen';
import PuestosScreen from './PuestosScreen';

const StaffApp = ({ db, user, onLogout, onGuardarNombre }) => {
  const { nav, navegar, reflejar, atras } = useNavegacion();
  const [buscado, setBuscado] = useState(false); // los tickets resueltos se leen al abrir el buscador
  const resumen = useResumenTI(db, user);
  const todosLosTickets = useTicketsTodos(db, buscado);
  const datosBusqueda = useMemo(() => ({ ...resumen.datos, tickets: todosLosTickets ?? resumen.datos.tickets }), [resumen.datos, todosLosTickets]);

  const screen = nav.screen === 'users' && user.role !== 'Administrador' ? 'dashboard' : nav.screen;

  const armarAviso = useCallback((t) => avisoParaTI(t, user.uid, resumen.usuarios), [user.uid, resumen.usuarios]);
  // Avisos de ticket nuevo, respuesta o ticket que me pasaron, con la app abierta: título de la pestaña y notificación del navegador
  const avisos = useAvisosRespuesta({
    nuevas: resumen.ticketsPendientes, cargando: resumen.cargandoTickets,
    textoPestana: tituloPestanaTI, armarAviso, tituloBase: tituloDe(screen, 'BETR MEDIA TECH'),
    onAbrir: (id) => navegar('solicitudes', { ticketId: id }),
  });

  // Las secciones reciben la dirección (`nav`) y con qué moverse; `nav.k` cambia cuando deben empezar de cero
  const ruta = { nav, onNavigate: navegar, onReflejar: reflejar, onAtras: atras };
  let contenido;
  if (screen === 'users') contenido = <UsersScreen db={db} currentUser={user} />;
  else if (screen === 'maintenance') contenido = <MaintenanceScreen key={nav.k} db={db} user={user} {...ruta} />;
  else if (screen === 'solicitudes') contenido = <SolicitudesScreen key={nav.k} db={db} user={user} {...ruta} />;
  else if (screen === 'puestos') contenido = <PuestosScreen key={nav.k} db={db} user={user} {...ruta} />;
  else contenido = <InventoryDashboard db={db} user={user} {...ruta} />;

  return (
    <AppShell user={user} screen={screen} onNavigate={navegar} onLogout={onLogout} onGuardarNombre={onGuardarNombre} resumen={resumen} avisos={avisos}
      datosBusqueda={datosBusqueda} onAbrirBuscador={() => setBuscado(true)}>
      {contenido}
    </AppShell>
  );
};

export default StaffApp;
