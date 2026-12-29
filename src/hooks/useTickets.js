// ─────────────────────────────────────────────
//  Solicitudes de soporte (tickets).
//  - useTicketsTI: bandeja de T.I. (tomar, responder, resolver).
//  - useMisTickets / useMiPuesto: lo que ve el colaborador.
//  Al resolver, la solicitud queda en la hoja de vida del puesto
//  (Novedad con quién la reportó + Correctivo con la solución) en el mismo lote.
// ─────────────────────────────────────────────

import { useEffect, useState } from 'react';
import {
  collection, doc, getDoc, getDocs, query, where, Timestamp, writeBatch, arrayUnion, arrayRemove, serverTimestamp,
} from 'firebase/firestore';
import { escuchar } from './useConexion';
import { TICKETS_PATH, PUESTOS_PATH, EQUIPOS_PATH } from '../config/firebase';
import { codigoTicket, tituloTicket, estaAbierto, vuelveDeMantenimiento, estadoAlResolver } from '../utils/tickets';
import { partirBase64, unirPartes, base64ABlob } from '../utils/adjuntos';

const HISTORIAL = 'historial';
const now = () => Timestamp.now();
const conId = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

// ── Archivos adjuntos ─────────────────────────
// Cada archivo (base64) va partido en documentos de tickets/{id}/partes, en el mismo lote
// que el mensaje. Devuelve las fichas que se guardan en el mensaje.
const escribirAdjuntos = (db, batch, ticketId, archivos = []) => archivos.map((a) => {
  const partes = partirBase64(a.base64);
  partes.forEach((datos, i) => batch.set(doc(db, TICKETS_PATH, ticketId, 'partes', `${a.id}_${i}`), { archivoId: a.id, orden: i, datos }));
  return { id: a.id, nombre: a.nombre, tipo: a.tipo, tamano: a.tamano, partes: partes.length };
});

// Escribe un ticket nuevo con sus archivos en un solo lote: se guarda todo o nada.
const escribirTicket = async (db, { persona, categoria, puesto, equipo, descripcion, urgencia, archivos = [] }, extra = {}) => {
  const codigo = codigoTicket();
  const b = writeBatch(db);
  const ref = doc(collection(db, TICKETS_PATH));
  const fichas = escribirAdjuntos(db, b, ref.id, archivos);
  b.set(ref, {
    codigo, creadoPor: persona, categoria, urgencia,
    puestoId: puesto?.id ?? null, puestoNombre: puesto?.nombre ?? '',
    equipoId: equipo?.id ?? null, equipoNombre: equipo?.nombre ?? '', equipoCodigo: equipo?.numeroInventario ?? '',
    descripcion: descripcion.trim(),
    // Hora del servidor: las reglas verifican que no se pueda inventar
    estado: 'recibido', creadoAt: serverTimestamp(), actualizado: serverTimestamp(),
    mensajes: [], vistoPorTI: false, vistoPorColaborador: true,
    ...(fichas.length ? { adjuntos: fichas } : {}),
    ...extra,
  });
  await b.commit();
  return { id: ref.id, codigo };
};

// Lee un adjunto y lo devuelve como Blob (para mostrarlo o descargarlo).
export const leerAdjunto = async (db, ticketId, adj) => {
  const snaps = await Promise.all(Array.from({ length: adj.partes }, (_, i) => getDoc(doc(db, TICKETS_PATH, ticketId, 'partes', `${adj.id}_${i}`))));
  if (snaps.some(sn => !sn.exists())) throw new Error('El archivo ya no está disponible.');
  return base64ABlob(unirPartes(snaps.map(sn => sn.data().datos)), adj.tipo);
};

// Al cambiar de nombre, mis tickets abiertos llevan el nuevo. Los de antes, que solo guardaban el nombre, quedan con mi cuenta.
export const renombrarEnTickets = async (db, user, nombre) => {
  const col = collection(db, TICKETS_PATH);
  const [porCuenta, porNombre] = await Promise.all([
    getDocs(query(col, where('tomadoPorUid', '==', user.uid))),
    getDocs(query(col, where('tomadoPor', '==', user.nombre || user.email))),
  ]);
  const mios = new Map([...porCuenta.docs, ...porNombre.docs.filter(d => !d.data().tomadoPorUid)].filter(d => estaAbierto(d.data())).map(d => [d.id, d]));
  if (!mios.size) return;
  const b = writeBatch(db);
  [...mios.keys()].slice(0, 500).forEach(id => b.update(doc(db, TICKETS_PATH, id), { tomadoPor: nombre, tomadoPorUid: user.uid }));
  await b.commit();
};

// Cómo está hoy el equipo de un ticket: undefined mientras carga, null si ya no está en el inventario.
export const useEquipoDelTicket = (db, equipoId) => {
  const [visto, setVisto] = useState({});
  useEffect(() => {
    if (!db || !equipoId) return undefined;
    return escuchar(doc(db, EQUIPOS_PATH, equipoId), snap => setVisto({ id: equipoId, equipo: snap.exists() ? { id: equipoId, ...snap.data() } : null }));
  }, [db, equipoId]);
  return visto.id === equipoId ? visto.equipo : undefined;
};

// Pasa tickets a otra persona de T.I. `persona`: { uid, nombre }. Devuelve cómo deshacerlo.
export const reasignarTickets = async (db, user, tickets, { uid, nombre }) => {
  const escribir = async (cambios) => {
    for (let i = 0; i < tickets.length; i += 400) {
      const b = writeBatch(db);
      tickets.slice(i, i + 400).forEach(t => b.update(doc(db, TICKETS_PATH, t.id), cambios(t)));
      await b.commit();
    }
  };
  const aviso = { autor: 'ti', nombre: user.nombre || user.email, texto: `${nombre} sigue con tu ticket.`, fecha: now(), reasignado: true };
  await escribir(() => ({
    estado: 'en_proceso', tomadoPor: nombre, tomadoPorUid: uid, asignadoSinVer: uid === user.uid ? null : uid, actualizado: now(), vistoPorTI: true, vistoPorColaborador: false,
    mensajes: arrayUnion(aviso),
  }));
  return () => escribir(t => ({
    estado: t.estado, tomadoPor: t.tomadoPor ?? null, tomadoPorUid: t.tomadoPorUid ?? null, asignadoSinVer: t.asignadoSinVer ?? null, actualizado: now(),
    vistoPorTI: t.vistoPorTI ?? true, vistoPorColaborador: t.vistoPorColaborador ?? true, mensajes: arrayRemove(aviso),
  }));
};

// ── Bandeja de T.I. ───────────────────────────
export const useTicketsTI = (db, user) => {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) return undefined;
    return escuchar(collection(db, TICKETS_PATH), snap => { setTickets(conId(snap)); setLoading(false); });
  }, [db]);

  const yo = () => user.nombre || user.email;
  const mensaje = (texto, adjuntos = []) => ({ autor: 'ti', nombre: yo(), texto: texto.trim(), fecha: now(), ...(adjuntos.length ? { adjuntos } : {}) });
  const ref = (t) => doc(db, TICKETS_PATH, t.id);
  const loTomoYo = () => ({ tomadoPor: yo(), tomadoPorUid: user.uid, asignadoSinVer: null });
  const equipoLog = (batch, equipoId, action, extra = {}) =>
    batch.set(doc(collection(db, EQUIPOS_PATH, equipoId, HISTORIAL)), { timestamp: now(), user: user.email, action, ...extra });

  // El equipo pudo eliminarse o darse de baja después del reporte: el ticket se atiende igual, sin cambiarle el estado.
  const leerEquipo = async (t) => {
    if (!t.equipoId) return null;
    const snap = await getDoc(doc(db, EQUIPOS_PATH, t.equipoId));
    return snap.exists() ? snap.data() : null;
  };
  const paraPersona = (texto) => Object.assign(new Error(texto), { paraPersona: texto });

  const marcarVisto = async (t) => {
    const cambios = { ...(t.vistoPorTI === false ? { vistoPorTI: true } : {}), ...(t.asignadoSinVer === user.uid ? { asignadoSinVer: null } : {}) };
    if (Object.keys(cambios).length === 0) return;
    const b = writeBatch(db); b.update(ref(t), cambios); await b.commit();
  };

  // Tomar: pasa a "En proceso". Si el problema es de un equipo, puede ir a mantenimiento.
  const tomar = async (t, { mantenimiento: pide = false, texto = '' } = {}) => {
    const equipo = pide ? await leerEquipo(t) : null;
    const mantenimiento = !!equipo && equipo.estado !== 'De Baja';
    const b = writeBatch(db);
    b.update(ref(t), {
      estado: 'en_proceso', ...loTomoYo(), actualizado: now(), vistoPorTI: true, vistoPorColaborador: false,
      ...(mantenimiento ? { equipoEnMantenimiento: true } : {}),
      ...(texto.trim() ? { mensajes: arrayUnion(mensaje(texto)) } : {}),
    });
    if (mantenimiento) {
      b.update(doc(db, EQUIPOS_PATH, t.equipoId), { estado: 'En Mantenimiento', estadoDesde: now() });
      equipoLog(b, t.equipoId, `En mantenimiento por el ticket ${t.codigo} (${t.creadoPor?.nombre ?? ''}).`);
    }
    await b.commit();
  };

  // El equipo de un ticket ya tomado se va a mantenimiento.
  const aMantenimiento = async (t) => {
    const equipo = await leerEquipo(t);
    if (!equipo) throw paraPersona('Ese equipo ya no está en el inventario.');
    if (equipo.estado === 'De Baja') throw paraPersona('Ese equipo está dado de baja: no va a mantenimiento.');
    const b = writeBatch(db);
    b.update(ref(t), { equipoEnMantenimiento: true });
    b.update(doc(db, EQUIPOS_PATH, t.equipoId), { estado: 'En Mantenimiento', estadoDesde: now() });
    equipoLog(b, t.equipoId, `En mantenimiento por el ticket ${t.codigo} (${t.creadoPor?.nombre ?? ''}).`);
    await b.commit();
  };

  // Ticket a nombre de otra persona (lo pidió por chat o en persona). `tomar`: queda en proceso de una vez.
  const crearPor = (persona, datos, tomarlo) => escribirTicket(db, {
    ...datos, persona: { uid: persona.uid ?? null, email: persona.email ?? '', nombre: persona.nombre ?? '' },
  }, { registradoPor: yo(), vistoPorTI: true, vistoPorColaborador: false, ...(tomarlo ? { estado: 'en_proceso', ...loTomoYo() } : {}) });

  // Pasarlo a otra persona de T.I. (o tomarlo uno mismo): quien reportó ve quién lo lleva ahora,
  // y a quien lo recibe se le avisa hasta que lo abra (`asignadoSinVer`).
  const reasignar = (t, persona) => reasignarTickets(db, user, [t], persona);

  // Responder un ticket sin atender también lo toma: la persona ve quién lo lleva.
  const responder = async (t, texto, archivos = []) => {
    const b = writeBatch(db);
    const fichas = escribirAdjuntos(db, b, t.id, archivos);
    b.update(ref(t), { mensajes: arrayUnion(mensaje(texto, fichas)), actualizado: now(), vistoPorTI: true, vistoPorColaborador: false,
      ...(t.estado === 'recibido' ? { estado: 'en_proceso', ...loTomoYo() } : {}) });
    await b.commit();
  };

  // Resolver: cierra la solicitud y (si se pide) la registra en la hoja de vida del puesto.
  // `estadoEquipo`: cómo queda si el ticket lo tenía en mantenimiento. Si ya cambió por otro lado, no se toca.
  const resolver = async (t, { solucion, registrarEnHoja = true, estadoEquipo = null }) => {
    const sol = solucion.trim();
    const equipo = await leerEquipo(t);
    const enHoja = registrarEnHoja && !!t.puestoId;
    // Reabierto: el reporte ya está en la hoja, solo se agrega el arreglo nuevo
    const yaReportado = t.enHoja ?? !!t.resueltoAt;
    const b = writeBatch(db);
    b.update(ref(t), {
      estado: 'resuelto', solucion: sol, resueltoAt: now(), resueltoPor: yo(), ...(t.tomadoPor ? { asignadoSinVer: null } : loTomoYo()), actualizado: now(), enHoja: enHoja || !!t.enHoja,
      vistoPorTI: true, vistoPorColaborador: false, equipoEnMantenimiento: false,
      mensajes: arrayUnion({ ...mensaje(sol), resolucion: true }),
    });
    if (enHoja) {
      const log = (entry) => b.set(doc(collection(db, PUESTOS_PATH, t.puestoId, HISTORIAL)), {
        responsable: yo(), ...entry, ticketId: t.id, timestamp: now(), user: user.email,
      });
      if (!yaReportado) log({ tipo: 'novedad', fecha: t.creadoAt ?? now(), descripcion: `${tituloTicket(t)}: ${t.descripcion} (ticket ${t.codigo})`, reporta: t.creadoPor?.nombre || t.creadoPor?.email || '' });
      log({ tipo: 'correctivo', fecha: now(), descripcion: sol, ...(t.equipoId ? { equipoId: t.equipoId } : {}) });
    }
    if (equipo) {
      if (vuelveDeMantenimiento(t, equipo)) b.update(doc(db, EQUIPOS_PATH, t.equipoId), { estado: estadoEquipo ?? estadoAlResolver(t, equipo), estadoDesde: now() });
      equipoLog(b, t.equipoId, `Mantenimiento correctivo (ticket ${t.codigo}).\n${sol}`,
        { tipo: 'correctivo', fecha: now(), descripcion: sol, responsable: yo() });
    }
    await b.commit();
  };

  const reabrir = async (t, texto = '') => {
    const b = writeBatch(db);
    b.update(ref(t), {
      estado: 'en_proceso', ...(t.tomadoPor ? {} : loTomoYo()), actualizado: now(), vistoPorColaborador: false,
      ...(texto.trim() ? { mensajes: arrayUnion(mensaje(texto)) } : {}),
    });
    await b.commit();
  };

  return { tickets, loading, marcarVisto, tomar, aMantenimiento, crearPor, reasignar, responder, resolver, reabrir };
};

// Todos los tickets, también los resueltos (buscador global): se leen al usarlo por primera vez.
export const useTicketsTodos = (db, activo) => {
  const [tickets, setTickets] = useState(null);
  useEffect(() => {
    if (!db || !activo) return undefined;
    return escuchar(collection(db, TICKETS_PATH), snap => setTickets(conId(snap)));
  }, [db, activo]);
  return tickets;
};

// Los tickets abiertos, para los conteos y avisos del encabezado. `loading` evita tomar la
// cola que ya existía al abrir la app como si fueran tickets nuevos.
export const useTicketsPendientes = (db, activo = true) => {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!db || !activo) return undefined;
    return escuchar(query(collection(db, TICKETS_PATH), where('estado', 'in', ['recibido', 'en_proceso'])),
      snap => { setTickets(conId(snap)); setLoading(false); });
  }, [db, activo]);
  return { tickets, loading };
};

// ── Lo que ve el colaborador ──────────────────
// Sus puestos (su correo está en "correos") y los equipos de cada uno.
export const useMiPuesto = (db, user) => {
  const [puestos, setPuestos] = useState([]);
  const [equipos, setEquipos] = useState({});
  const [loading, setLoading] = useState(true);
  const correo = (user?.email ?? '').toLowerCase();

  useEffect(() => {
    if (!db || !correo) return undefined;
    return escuchar(query(collection(db, PUESTOS_PATH), where('correos', 'array-contains', correo)),
      snap => { setPuestos(conId(snap).filter(p => !p.eliminado && !p.archivado)); setLoading(false); });
  }, [db, correo]);

  const ids = puestos.map(p => p.id).join('|');
  useEffect(() => {
    if (!db || !ids) { setEquipos({}); return undefined; }
    // Una consulta por puesto: las reglas solo dejan leer equipos de un puesto propio
    const unsubs = ids.split('|').map(id => escuchar(
      query(collection(db, EQUIPOS_PATH), where('puestoId', '==', id)),
      snap => setEquipos(prev => ({ ...prev, [id]: conId(snap).filter(e => e.estado !== 'De Baja') })),
    ));
    return () => unsubs.forEach(u => u());
  }, [db, ids]);

  return { puestos, equipos, loading };
};

export const useMisTickets = (db, user) => {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    return escuchar(query(collection(db, TICKETS_PATH), where('creadoPor.uid', '==', user.uid)),
      snap => { setTickets(conId(snap)); setLoading(false); });
  }, [db, user?.uid]);

  const yo = { uid: user?.uid, email: (user?.email ?? '').toLowerCase(), nombre: user?.nombre || user?.displayName || '' };
  const crear = async (datos) => (await escribirTicket(db, { ...datos, persona: yo })).codigo;

  // `reabrir`: el problema volvió. El ticket regresa a la cola de T.I. con lo que la persona cuenta.
  const comentar = async (t, texto, archivos = [], { reabrir = false } = {}) => {
    const b = writeBatch(db);
    const fichas = escribirAdjuntos(db, b, t.id, archivos);
    b.update(doc(db, TICKETS_PATH, t.id), {
      mensajes: arrayUnion({ autor: 'colaborador', nombre: user.nombre || user.email, texto: texto.trim(), fecha: Timestamp.now(), ...(reabrir ? { reapertura: true } : {}), ...(fichas.length ? { adjuntos: fichas } : {}) }),
      actualizado: Timestamp.now(), vistoPorTI: false, vistoPorColaborador: true, ...(reabrir ? { estado: 'recibido' } : {}),
    });
    await b.commit();
  };

  const marcarVisto = async (t) => {
    if (t.vistoPorColaborador === false) {
      const b = writeBatch(db); b.update(doc(db, TICKETS_PATH, t.id), { vistoPorColaborador: true }); await b.commit();
    }
  };

  return { tickets, loading, crear, comentar, marcarVisto };
};
