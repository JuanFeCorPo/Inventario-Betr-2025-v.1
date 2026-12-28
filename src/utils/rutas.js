// ─────────────────────────────────────────────
//  Direcciones de la app (después del #): cada sección, ticket, puesto y equipo
//  tiene la suya, para recargar, volver con Atrás y compartir el enlace.
//    #/                          Inicio            #/inventario?categoria=CPU   la lista
//    #/equipo/ID                 ficha             #/tickets/ID
//    #/puestos/ID                hoja de vida      #/mantenimientos?ver=urgencia
//    #/usuarios
//  Lógica pura; el historial del navegador lo maneja hooks/useNavegacion.js.
// ─────────────────────────────────────────────

const SECCIONES = { solicitudes: ['tickets', 'ticketId'], puestos: ['puestos', 'puestoId'], maintenance: ['mantenimientos'], users: ['usuarios'] };
export const TITULOS = { solicitudes: 'Tickets', puestos: 'Puestos', maintenance: 'Mantenimientos', users: 'Usuarios' };
export const tituloDe = (screen, base) => (TITULOS[screen] ? `${TITULOS[screen]} · ${base}` : base);

const conConsulta = (ruta, datos) => {
  const q = new URLSearchParams(Object.entries(datos).filter(([, v]) => v)).toString();
  return `#/${ruta}${q ? `?${q}` : ''}`;
};

export const aRuta = (screen, params = {}) => {
  if (SECCIONES[screen]) {
    const [ruta, id] = SECCIONES[screen];
    return conConsulta(id && params[id] ? `${ruta}/${encodeURIComponent(params[id])}` : ruta, { ver: params.ver, q: params.q });
  }
  if (params.equipoId) return `#/equipo/${encodeURIComponent(params.equipoId)}`;
  const f = params.filtro ?? {};
  const categoria = f.categoria && f.categoria !== 'Todos' ? f.categoria : '';
  const lista = !categoria && !f.termino && (f.lista || f.categoria === 'Todos');
  const datos = { categoria, estado: f.estado && f.estado !== 'Activos' ? f.estado : '', q: f.termino, lista: lista ? '1' : '' };
  return Object.values(datos).some(Boolean) ? conConsulta('inventario', datos) : '#/';
};

const decodificar = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

export const deRuta = (hash) => {
  const [camino, consulta = ''] = String(hash ?? '').replace(/^#\/?/, '').split('?');
  const [ruta, id] = camino.split('/').map(decodificar);
  const q = new URLSearchParams(consulta);
  const seccion = Object.entries(SECCIONES).find(([, [r]]) => r === ruta);
  if (seccion) {
    const [screen, [, claveId]] = seccion;
    const params = {};
    if (claveId && id) params[claveId] = id;
    if (q.get('ver')) params.ver = q.get('ver');
    if (q.get('q')) params.q = q.get('q');
    return { screen, params };
  }
  if (ruta === 'equipo' && id) return { screen: 'dashboard', params: { equipoId: id } };
  if (ruta === 'inventario') {
    const filtro = {};
    if (q.get('categoria')) filtro.categoria = q.get('categoria');
    if (q.get('estado')) filtro.estado = q.get('estado');
    if (q.get('q')) filtro.termino = q.get('q');
    if (q.get('lista')) filtro.lista = true;
    return { screen: 'dashboard', params: { filtro } };
  }
  return { screen: 'dashboard', params: {} };
};
