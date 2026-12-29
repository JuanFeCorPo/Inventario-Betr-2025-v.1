// ─────────────────────────────────────────────
//  Solicitudes de soporte (tickets). Lógica pura, sin React ni Firebase.
//  Un colaborador reporta un problema de un equipo de su puesto o uno general
//  (internet, programas, cuentas…). T.I. lo toma, responde y lo resuelve; al
//  resolverlo queda en la hoja de vida del puesto (Novedad + Correctivo).
// ─────────────────────────────────────────────

import { ENCARGADO_SIN_PUESTO } from '../config/constants';

export const CATEGORIAS_TICKET = {
  equipo:    { label: 'Un equipo de mi puesto', corto: 'Equipo' },
  internet:  { label: 'Internet o red',          corto: 'Internet' },
  software:  { label: 'Programas o aplicaciones', corto: 'Programas' },
  cuentas:   { label: 'Cuentas y accesos',        corto: 'Cuentas' },
  impresora: { label: 'Impresora',                corto: 'Impresora' },
  otro:      { label: 'Otro',                     corto: 'Otro' },
};

export const ESTADOS_TICKET = {
  recibido:   { label: 'Recibido',   cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  en_proceso: { label: 'En proceso', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  resuelto:   { label: 'Resuelto',   cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};
export const ABIERTOS = ['recibido', 'en_proceso'];
export const estaAbierto = (t) => ABIERTOS.includes(t?.estado);

export const URGENCIAS = {
  normal:  { label: 'Puedo seguir trabajando' },
  bloquea: { label: 'No puedo trabajar' },
};

const ms = (v) => v?.toMillis?.() ?? (v instanceof Date ? v.getTime() : 0);

// Código corto para nombrar la solicitud por teléfono o chat: "T-0311-4F2"
export const codigoTicket = (fecha = new Date(), azar = Math.random) => {
  const pad = (n) => String(n).padStart(2, '0');
  const sufijo = Math.floor(azar() * 36 ** 3).toString(36).toUpperCase().padStart(3, '0');
  return `T-${pad(fecha.getDate())}${pad(fecha.getMonth() + 1)}-${sufijo}`;
};

// "Mouse Logitech · no responde" / "Internet o red"
export const tituloTicket = (t) => (t.categoria === 'equipo' && t.equipoNombre
  ? `${t.equipoNombre}${t.equipoCodigo ? ` (${t.equipoCodigo})` : ''}`
  : CATEGORIAS_TICKET[t.categoria]?.label ?? 'Ticket');

// Abiertos primero; entre abiertos, los que impiden trabajar y luego los más antiguos.
// Resueltos: los más recientes primero.
export const ordenarTickets = (tickets) => [...tickets].sort((a, b) => {
  const ab = estaAbierto(a), bb = estaAbierto(b);
  if (ab !== bb) return ab ? -1 : 1;
  if (ab) {
    const ua = a.urgencia === 'bloquea' ? 0 : 1, ub = b.urgencia === 'bloquea' ? 0 : 1;
    return ua - ub || ms(a.creadoAt) - ms(b.creadoAt);
  }
  return ms(b.resueltoAt ?? b.actualizado) - ms(a.resueltoAt ?? a.actualizado);
});

// Me lo pasaron y todavía no lo he abierto.
export const meLoAsignaron = (t, uid) => !!uid && estaAbierto(t) && t.asignadoSinVer === uid;

// Está en proceso a nombre de alguien que ya no atiende tickets (sin acceso o con otro rol).
// `usuarios`: las cuentas, o null si no se han leído (el Lector no las ve): entonces no se sabe.
export const sinQuienAtienda = (t, usuarios) => t.estado === 'en_proceso' && !!usuarios?.length && !!t.tomadoPor
  && !usuarios.some(u => atiende(u) && esMio(t, { uid: u.id, nombre: u.nombre, email: u.email }));
const atiende = (u) => u.role === 'Administrador' && (u.active ?? true);

// Para T.I.: solicitudes que piden atención (nuevas, con un mensaje sin leer, que me acaban de pasar o que se quedaron sin quien las atienda).
export const pendientesTI = (tickets, uid, usuarios = null) => tickets.filter(t => t.estado === 'recibido' || (estaAbierto(t) && t.vistoPorTI === false) || meLoAsignaron(t, uid) || sinQuienAtienda(t, usuarios));

// "hace 5 min", "hace 3 h", "hace 2 días", o la fecha
export const haceCuanto = (v, ahora = Date.now()) => {
  const t = ms(v);
  if (!t) return '';
  const min = Math.floor((ahora - t) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `hace ${d} día${d === 1 ? '' : 's'}`;
  return `el ${new Date(t).toLocaleDateString('es-CO')}`;
};

// Valida lo que el colaborador escribe antes de enviar.
// `deOtro`: lo escribe T.I. a nombre de otra persona.
export const validarTicket = ({ categoria, equipoId, descripcion, persona, deOtro = false, faltaPuesto = false }) => {
  const errores = {};
  if (deOtro && !persona) errores.persona = 'Elige quién lo pide.';
  if (!CATEGORIAS_TICKET[categoria]) errores.categoria = 'Elige qué tipo de problema es.';
  if (categoria === 'equipo' && !equipoId) errores.equipoId = 'Elige el equipo que falla.';
  if (categoria && categoria !== 'equipo' && faltaPuesto) errores.puesto = 'Elige el puesto donde pasa.';
  const d = String(descripcion ?? '').trim();
  if (d.length < 5) errores.descripcion = deOtro ? 'Escribe qué pasa (al menos unas palabras).' : 'Cuéntanos qué pasa (al menos unas palabras).';
  if (d.length > 2000) errores.descripcion = 'Máximo 2000 caracteres.';
  return errores;
};

// ── Vista del colaborador ──
// Quién atiende, en corto: "Juan Felipe Cortés" → "Juan"; un correo → lo de antes de la @.
// Si se tomó cuando T.I. aún no tenía nombre (quedó el correo) y luego respondió ya con
// su nombre, se usa ese nombre.
export const quienAtiende = (t) => {
  const s = String(t?.tomadoPor ?? '').trim();
  if (!s) return '';
  if (!s.includes('@')) return s.split(/\s+/)[0];
  // Si lo pasaron a otra persona, los mensajes de antes son de quien lo llevaba
  const mensajes = t.mensajes ?? [];
  const conNombre = mensajes.slice(mensajes.findLastIndex(m => m.reasignado) + 1).reverse().find(m => m.autor === 'ti' && m.nombre && !String(m.nombre).includes('@'));
  return conNombre ? String(conNombre.nombre).trim().split(/\s+/)[0] : s.split('@')[0];
};

// Volvió a abrirse después de resuelto (lo pidió la persona o lo hizo T.I.). `cuando` puede faltar.
export const reapertura = (t) => (estaAbierto(t) && t.resueltoAt
  ? { cuando: (t.mensajes ?? []).filter(m => m.reapertura).at(-1)?.fecha ?? null } : null);

// La línea que responde "¿qué pasa con mi problema?" (la etiqueta ya dice el estado).
export const lineaParaColaborador = (t, ahora = Date.now()) => {
  if (t.estado === 'resuelto') return `Resuelto ${haceCuanto(t.resueltoAt ?? t.actualizado, ahora)}`.trim();
  const cuando = haceCuanto(t.actualizado ?? t.creadoAt, ahora);
  const quien = quienAtiende(t);
  const que = t.estado === 'en_proceso'
    ? (quien ? `Lo atiende ${quien}` : 'T.I. lo está atendiendo')
    : 'T.I. lo revisará pronto';
  return cuando ? `${que} · ${cuando}` : que;
};

export const tieneRespuestaNueva = (t) => t?.vistoPorColaborador === false;

// Qué fue lo nuevo. Tomar el ticket también es una novedad, pero no es una respuesta.
export const novedadParaColaborador = (t) => {
  if (t.estado === 'resuelto') return { titulo: 'T.I. resolvió tu ticket', etiqueta: 'Resuelto' };
  const ultimo = (t.mensajes ?? []).at(-1);
  // Responder guarda el mensaje y la fecha del ticket a la vez; tomarlo solo cambia la del ticket
  const respondio = ultimo?.autor === 'ti' && Math.abs(ms(t.actualizado) - ms(ultimo.fecha)) < 5000;
  if (respondio) return { titulo: 'T.I. te respondió', etiqueta: 'Respuesta nueva' };
  if (t.estado === 'en_proceso') return { titulo: `${quienAtiende(t) || 'T.I.'} tomó tu ticket`, etiqueta: 'En proceso' };
  if (t.registradoPor) return { titulo: 'T.I. registró un ticket a tu nombre', etiqueta: 'Nuevo' };
  return { titulo: 'T.I. te respondió', etiqueta: 'Respuesta nueva' };
};

// Para el colaborador: primero lo que T.I. le respondió, luego lo abierto (lo más
// reciente arriba) y al final lo resuelto.
export const ordenarParaColaborador = (tickets) => [...tickets].sort((a, b) => {
  const na = tieneRespuestaNueva(a) ? 0 : 1, nb = tieneRespuestaNueva(b) ? 0 : 1;
  if (na !== nb) return na - nb;
  const ab = estaAbierto(a), bb = estaAbierto(b);
  if (ab !== bb) return ab ? -1 : 1;
  return ms(b.actualizado ?? b.creadoAt) - ms(a.actualizado ?? a.creadoAt);
});

// ── Avisos mientras la app está abierta ──
// Identifica "una respuesta nueva": cambia cuando T.I. escribe otra vez o cambia el estado.
export const firmaRespuesta = (t) => `${t.id}|${(t.mensajes ?? []).length}|${t.estado}`;

// "(2) Novedades de T.I. · BETR MEDIA TECH" en la pestaña; sin novedades, el título normal.
export const tituloPestana = (base, nuevas) => (nuevas > 0 ? `(${nuevas}) Novedades de T.I. · ${base}` : base);

// Lado de T.I.: "(2) BETR MEDIA TECH" y la notificación de un ticket nuevo o de una respuesta.
export const tituloPestanaTI = (base, pendientes) => (pendientes > 0 ? `(${pendientes}) ${base}` : base);

const primerNombreDe = (t) => {
  const n = String(t?.creadoPor?.nombre ?? '').trim().split(/\s+/)[0];
  return n || String(t?.creadoPor?.email ?? '').split('@')[0] || 'Alguien';
};
export const avisoParaTI = (t, uid, usuarios = null) => {
  const quien = primerNombreDe(t);
  if (sinQuienAtienda(t, usuarios) && t.vistoPorTI !== false) return { titulo: 'Un ticket quedó sin quien lo atienda', cuerpo: `${quien} · ${tituloTicket(t)}`, urgente: t.urgencia === 'bloquea' };
  if (meLoAsignaron(t, uid) && t.vistoPorTI !== false) return { titulo: 'Te asignaron un ticket', cuerpo: `${quien} · ${tituloTicket(t)}`, urgente: t.urgencia === 'bloquea' };
  const ultimo = (t.mensajes ?? []).at(-1);
  if (ultimo && ultimo.autor === 'colaborador') {
    const texto = String(ultimo.texto ?? '').replace(/\s+/g, ' ').trim();
    return { titulo: ultimo.reapertura ? `${quien} reabrió su ticket` : `${quien} respondió`, cuerpo: `${tituloTicket(t)}${texto ? `: ${texto.slice(0, 100)}` : ''}`, urgente: t.urgencia === 'bloquea' };
  }
  return t.urgencia === 'bloquea'
    ? { titulo: `Urgente: ${quien} no puede trabajar`, cuerpo: tituloTicket(t), urgente: true }
    : { titulo: 'Nuevo ticket', cuerpo: `${quien} · ${tituloTicket(t)}`, urgente: false };
};

// ── Ticket a nombre de otra persona (lo registra T.I.) ──
// A quién se le puede registrar: quienes ya entraron a la app (tienen `uid` y verán el ticket) y
// las personas de los puestos que aún no han entrado (sin `uid`: el ticket queda solo para T.I.).
// Devuelve [{ clave, uid, nombre, email, puestos }], por nombre.
export const personasParaTicket = (usuarios, puestos) => {
  const limpio = (s) => String(s ?? '').trim();
  const m = new Map();
  for (const u of usuarios) {
    const email = limpio(u.email).toLowerCase();
    if (u.active !== false && email) m.set(email, { clave: email, uid: u.id, nombre: limpio(u.nombre), email, puestos: [] });
  }
  for (const p of puestos) {
    for (const x of p.personas ?? []) {
      const email = limpio(x.correo).toLowerCase();
      const nombre = limpio(x.nombre);
      const clave = email || nombre.toLowerCase();
      if (!clave) continue;
      const persona = m.get(clave) ?? m.set(clave, { clave, uid: null, nombre, email, puestos: [] }).get(clave);
      if (!persona.nombre) persona.nombre = nombre;
      if (!persona.puestos.some(q => q.id === p.id)) persona.puestos.push(p);
    }
  }
  return [...m.values()].sort((a, b) => (a.nombre || a.email).localeCompare(b.nombre || b.email, 'es'));
};

// ── De quién es y repetidos ──
// Manda la cuenta (`tomadoPorUid`). Los tickets de antes solo guardaban el nombre (o el correo, si no tenía).
export const esMio = (t, user) => (t.tomadoPorUid ? t.tomadoPorUid === user?.uid : !!t.tomadoPor && t.tomadoPor === (user?.nombre || user?.email));

// El ticket abierto que ya hay sobre un equipo (el más reciente), para no reportarlo dos veces.
export const ticketRepetido = (tickets, equipoId) => (equipoId
  ? tickets.filter(t => estaAbierto(t) && t.equipoId === equipoId).sort((a, b) => ms(b.creadoAt) - ms(a.creadoAt))[0] ?? null
  : null);

// A quién se le puede pasar un ticket: administradores activos, menos quien ya lo lleva.
// [{ uid, nombre, etiqueta }]: si dos se llaman igual, la etiqueta lleva el correo.
export const personasQueAtienden = (usuarios, t) => {
  const admins = usuarios.filter(u => atiende(u) && (u.nombre || u.email)).map(u => ({ ...u, visible: u.nombre || u.email }));
  return admins.filter(u => !esMio(t, { uid: u.id, nombre: u.nombre, email: u.email }))
    .map(u => ({ uid: u.id, nombre: u.visible, etiqueta: admins.filter(x => x.visible === u.visible).length > 1 ? `${u.visible} (${u.email})` : u.visible }))
    .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
};

// ── El equipo del ticket ──
// Manda lo último que se hizo con el equipo: el ticket solo lo saca de mantenimiento si sigue ahí por él.
export const vuelveDeMantenimiento = (t, equipo) => !!t.equipoEnMantenimiento && equipo?.estado === 'En Mantenimiento';
// Cómo se propone que quede: si ya no está en un puesto en uso, vuelve a stock.
export const salioDelPuesto = (t, equipo) => !!t.puestoId && (!equipo?.puestoId || equipo.personaEncargada === ENCARGADO_SIN_PUESTO);
export const estadoAlResolver = (t, equipo) => (salioDelPuesto(t, equipo) ? 'Disponible' : 'En Uso');
