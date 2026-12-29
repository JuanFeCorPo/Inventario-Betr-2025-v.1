// ─────────────────────────────────────────────
//  Puestos de trabajo + hoja de vida.
//  Una sola acción en la app actualiza a la vez el puesto, el equipo
//  y el historial de ambos (antes había que llenarlo en varios sitios).
// ─────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import {
  collection, collectionGroup, doc, getDocs, query, Timestamp, where, writeBatch, deleteField,
} from 'firebase/firestore';
import { escuchar } from './useConexion';
import { PUESTOS_PATH, EQUIPOS_PATH } from '../config/firebase';
import { CATEGORIAS_CON_MANTENIMIENTO, ENCARGADO_SIN_PUESTO } from '../config/constants';
import { esElMismo, faltantesEnPuestos, ultimoTrasAnular } from '../utils/historial';
import { vaEnCronograma } from '../utils/maintenance';
import { etiquetaCasilla, etiquetaEquipo, limpiarPersonas, casillaDe, recientesPrimero, moverPersonas, nombresPersonas, archivadosRecientesPrimero, saleAlQuedar } from '../utils/puestos';

const HISTORIAL = 'historial';

// Fecha 'YYYY-MM-DD' del formulario → Timestamp a mediodía local (evita saltos de día por zona horaria).
const fechaATimestamp = (fecha) => {
  const [y, m, d] = fecha.split('-').map(Number);
  return Timestamp.fromDate(new Date(y, m - 1, d, 12));
};

// En la hoja del puesto, un registro de otro equipo que no es el computador dice de cuál es.
const enLaHojaDelPuesto = (equipo, descripcion) => {
  const d = String(descripcion ?? '').trim();
  return equipo && casillaDe(equipo) !== 'principal' ? `${etiquetaEquipo(equipo)}: ${d}` : d;
};

const usePuestos = (db, user) => {
  // Todos los documentos (incluidos los eliminados, que quedan ocultos para poder deshacer)
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) return undefined;
    return escuchar(query(collection(db, PUESTOS_PATH)),
      snap => { setTodos(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); });
  }, [db]);

  // Los archivados (el "portátiles backup" de las hojas de Sheets) no salen en la lista normal.
  const puestos = useMemo(() => todos.filter(p => !p.eliminado && !p.archivado), [todos]);
  const archivados = useMemo(() => archivadosRecientesPrimero(todos.filter(p => !p.eliminado && p.archivado)), [todos]);
  // Solo para nombrarlos (el reporte por periodo): ya no se ven en la app
  const eliminados = useMemo(() => todos.filter(p => p.eliminado), [todos]);
  // Para no volver a ofrecer la importación si ya se hizo (aunque luego se eliminen puestos)
  const hayImportados = useMemo(() => todos.some(p => p.origen === 'hoja-de-vida'), [todos]);

  const now = () => Timestamp.now();
  // Devuelve la referencia del registro (Deshacer lo borra).
  const puestoLog = (batch, puestoId, entry) => {
    const ref = doc(collection(db, PUESTOS_PATH, puestoId, HISTORIAL));
    batch.set(ref, { fecha: now(), responsable: user.nombre || user.email, ...entry, timestamp: now(), user: user.email });
    return ref;
  };
  const equipoLog = (batch, equipoId, action, extra = {}) => {
    const ref = doc(collection(db, EQUIPOS_PATH, equipoId, HISTORIAL));
    batch.set(ref, { timestamp: now(), user: user.email, action, ...extra });
    return ref;
  };

  // Lo que sale de una casilla queda anotado con su casilla: así la hoja de vida
  // lo muestra tachado en la columna correcta (como en el Excel).
  const retiradoDe = (e) => ({ retirado: { equipoId: e.id, codigo: e.numeroInventario ?? '', nombre: e.nombre ?? '', casilla: casillaDe(e) } });

  // ── Deshacer ─────────────────────────────────
  // Cada acción devuelve una función que deja los equipos como estaban y borra
  // los registros que creó en la hoja del puesto (el historial del equipo no se
  // borra: queda la nota "Se deshizo…").
  const CAMPOS_REVERSIBLES = ['puestoId', 'personaEncargada', 'estado', 'estadoDesde', 'condicion', 'casilla', 'sinMantenimiento', 'sinMantenimientoPorArchivo'];
  const foto = (e) => ({ id: e.id, ...Object.fromEntries(CAMPOS_REVERSIBLES.map(k => [k, e[k]])) });
  const conDeshacer = (fotos, refs, que, marca = null) => async () => {
    const batch = writeBatch(db);
    if (marca) batch.update(marca.ref, { [marca.campo]: marca.valor });
    for (const { id, ...antes } of fotos) {
      batch.update(doc(db, EQUIPOS_PATH, id), Object.fromEntries(Object.entries(antes).map(([k, v]) => [k, v === undefined ? deleteField() : v])));
      equipoLog(batch, id, `Se deshizo: ${que}`);
    }
    refs.forEach(r => batch.delete(r));
    await batch.commit();
  };

  // ── Crear / editar puesto ────────────────────
  // Si cambia el nombre, el "Encargado" de sus equipos en el inventario se actualiza también.
  // Al editar llegan solo los campos que se cambiaron: lo que otro cambió mientras tanto no se pisa.
  // Devuelve el id del puesto (al crear, la pantalla abre su hoja para armarlo).
  const savePuesto = async ({ id, nombre, area, grupo, grupoOrden, personas, observaciones }, equiposDelPuesto = []) => {
    const lista = personas && limpiarPersonas(personas);
    const data = Object.fromEntries(Object.entries({
      nombre: nombre?.trim(), area,
      grupo: grupo?.trim(), grupoOrden,
      personas: lista, correos: lista?.map(p => p.correo).filter(Boolean),
      observaciones: observaciones?.trim(),
    }).filter(([, v]) => v !== undefined));
    const batch = writeBatch(db);
    let puestoId = id;
    if (id) {
      if (Object.keys(data).length === 0) return id;
      batch.update(doc(db, PUESTOS_PATH, id), data);
      if (data.nombre) equiposDelPuesto
        .filter(e => e.personaEncargada !== data.nombre)
        .forEach(e => batch.update(doc(db, EQUIPOS_PATH, e.id), { personaEncargada: data.nombre }));
    } else {
      const ref = doc(collection(db, PUESTOS_PATH));
      puestoId = ref.id;
      batch.set(ref, { ...data, createdAt: now(), addedByEmail: user.email });
      puestoLog(batch, ref.id, { tipo: 'nota', descripcion: 'Puesto creado.' });
    }
    await batch.commit();
    return puestoId;
  };

  // ── Una casilla que el puesto no necesita (ver noAplicaCasilla) ──
  // `equipoId` = el computador para el que no aplica; null la vuelve a pedir.
  const marcarNoAplica = async (puesto, casilla, equipoId) => {
    const ref = doc(db, PUESTOS_PATH, puesto.id);
    const campo = `noAplica.${casilla}`;
    const batch = writeBatch(db);
    batch.update(ref, { [campo]: equipoId ?? deleteField() });
    const nota = puestoLog(batch, puesto.id, { tipo: 'nota', descripcion: `${etiquetaCasilla(casilla)}: ${equipoId ? 'no aplica' : 'vuelve a aplicar'} en este puesto.` });
    await batch.commit();
    return async () => {
      const b = writeBatch(db);
      b.update(ref, { [campo]: puesto.noAplica?.[casilla] ?? deleteField() });
      b.delete(nota);
      await b.commit();
    };
  };
  // Si llega un equipo a una casilla que "no aplicaba", la marca se quita: si después sale, el puesto lo vuelve a pedir.
  const quitarNoAplica = (batch, puesto, casilla) => {
    const valor = puesto.noAplica?.[casilla];
    if (!valor) return null;
    const marca = { ref: doc(db, PUESTOS_PATH, puesto.id), campo: `noAplica.${casilla}`, valor };
    batch.update(marca.ref, { [marca.campo]: deleteField() });
    return marca;
  };

  // Archivar un puesto apaga el mantenimiento de su computador. Al salir de ahí, por cualquier camino, lo vuelve a pedir.
  const vuelveAMantenimiento = (e) => (e.sinMantenimientoPorArchivo ? { sinMantenimiento: deleteField(), sinMantenimientoPorArchivo: deleteField() } : {});

  // Datos que recibe un equipo al entrar a un puesto (en la casilla elegida).
  const entrarAlPuesto = (equipo, puesto, casilla) => {
    const changes = { puestoId: puesto.id, personaEncargada: puesto.nombre, ...vuelveAMantenimiento(equipo) };
    if (casilla && casillaDe({ ...equipo, casilla: undefined }) !== casilla) changes.casilla = casilla;
    else if (equipo.casilla) changes.casilla = deleteField();
    if (equipo.estado === 'Disponible') {
      changes.estado = 'En Uso';
      changes.estadoDesde = now();
      if (equipo.condicion === 'Nuevo') changes.condicion = 'Usado';
    }
    return changes;
  };

  // Datos que recibe un equipo al salir de un puesto.
  const salirDelPuesto = (equipo, estado) => {
    const changes = { puestoId: deleteField(), personaEncargada: ENCARGADO_SIN_PUESTO, ...vuelveAMantenimiento(equipo) };
    if (estado && estado !== equipo.estado) { changes.estado = estado; changes.estadoDesde = now(); }
    return changes;
  };

  // ── Agregar un equipo a una casilla del puesto ──
  // `origen` = puesto donde estaba antes (si estaba en otro).
  const asignarEquipo = async (puesto, equipo, origen = null, casilla = null) => {
    const batch = writeBatch(db);
    batch.update(doc(db, EQUIPOS_PATH, equipo.id), entrarAlPuesto(equipo, puesto, casilla));
    equipoLog(batch, equipo.id, `Asignado al puesto "${puesto.nombre}".${origen ? `\nVenía de "${origen.nombre}".` : ''}`);
    const refs = [puestoLog(batch, puesto.id, { tipo: 'cambio', equipoId: equipo.id, descripcion: `Se agrega ${etiquetaEquipo(equipo)}.` })];
    if (origen) refs.push(puestoLog(batch, origen.id, { tipo: 'cambio', equipoId: equipo.id, ...retiradoDe(equipo), descripcion: `Sale ${etiquetaEquipo(equipo)}: pasa a "${puesto.nombre}".` }));
    const marca = quitarNoAplica(batch, puesto, casilla ?? casillaDe(equipo));
    await batch.commit();
    return conDeshacer([foto(equipo)], refs, `agregar ${etiquetaEquipo(equipo)} a "${puesto.nombre}".`, marca);
  };

  // ── Asignar varios equipos a un puesto ───────
  // `lista`: [{ item, puesto }] (puesto = donde está ahora, o null). Cada uno va a su casilla.
  const asignarVarios = async (destino, lista) => {
    const refs = []; const marcas = [];
    await enLotes(lista, (batch, { item, puesto: origen }) => {
      batch.update(doc(db, EQUIPOS_PATH, item.id), entrarAlPuesto(item, destino, casillaDe(item)));
      const marca = quitarNoAplica(batch, destino, casillaDe(item));
      if (marca) marcas.push(marca);
      equipoLog(batch, item.id, `Asignado al puesto "${destino.nombre}".${origen ? `\nVenía de "${origen.nombre}".` : ''}`);
      refs.push(puestoLog(batch, destino.id, { tipo: 'cambio', equipoId: item.id, descripcion: `Se agrega ${etiquetaEquipo(item)}.` }));
      if (origen) refs.push(puestoLog(batch, origen.id, { tipo: 'cambio', equipoId: item.id, ...retiradoDe(item), descripcion: `Sale ${etiquetaEquipo(item)}: pasa a "${destino.nombre}".` }));
    });
    const deshacer = deshacerLote(lista.map(x => foto(x.item)), refs, `asignar a "${destino.nombre}".`);
    return async () => {
      await deshacer();
      if (!marcas.length) return;
      const batch = writeBatch(db);
      marcas.forEach(m => batch.update(m.ref, { [m.campo]: m.valor }));
      await batch.commit();
    };
  };

  // ── Quitar un equipo del puesto ──────────────
  const retirarEquipo = async (puesto, equipo, { estado, motivo }) => {
    const batch = writeBatch(db);
    batch.update(doc(db, EQUIPOS_PATH, equipo.id), salirDelPuesto(equipo, estado));
    const motivoTxt = motivo?.trim() ? `\nMotivo: ${motivo.trim()}` : '';
    equipoLog(batch, equipo.id, `Retirado del puesto "${puesto.nombre}". Queda ${estado}.${motivoTxt}`);
    const ref = puestoLog(batch, puesto.id, { tipo: 'cambio', equipoId: equipo.id, ...retiradoDe(equipo), descripcion: `Se retira ${etiquetaEquipo(equipo)} (queda ${estado}).${motivoTxt}` });
    await batch.commit();
    return conDeshacer([foto(equipo)], [ref], `retirar ${etiquetaEquipo(equipo)} de "${puesto.nombre}".`);
  };

  // ── Dar de baja (uno o varios) ───────────────
  // Si el equipo está en un puesto, sale de él y queda tachado en su hoja de vida.
  // `lista`: [{ item, puesto }] (puesto = null si no está en ninguno).
  const POR_LOTE = 120; // hasta 4 escrituras por equipo; Firestore admite 500 por lote
  const enLotes = async (lista, escribir) => {
    for (let i = 0; i < lista.length; i += POR_LOTE) {
      const batch = writeBatch(db);
      lista.slice(i, i + POR_LOTE).forEach(x => escribir(batch, x));
      await batch.commit();
    }
  };
  const fotoBaja = (e) => ({ ...foto(e), fecha_baja: e.fecha_baja, motivo_baja: e.motivo_baja });
  const deshacerLote = (fotos, refs, que) => async () => {
    for (let i = 0; i < fotos.length || i < refs.length; i += POR_LOTE) await conDeshacer(fotos.slice(i, i + POR_LOTE), refs.slice(i, i + POR_LOTE), que)();
  };

  const darDeBaja = async (lista, { motivo, fecha }) => {
    const fechaTs = fechaATimestamp(fecha);
    const refs = [];
    await enLotes(lista, (batch, { item, puesto }) => {
      batch.update(doc(db, EQUIPOS_PATH, item.id), {
        ...(puesto ? salirDelPuesto(item, null) : {}), estado: 'De Baja', estadoDesde: now(), fecha_baja: fechaTs, motivo_baja: motivo,
      });
      equipoLog(batch, item.id, `Equipo dado de baja.${puesto ? ` Sale del puesto "${puesto.nombre}".` : ''}\nMotivo: ${motivo}`, { fechaBaja: fechaTs });
      if (puesto) refs.push(puestoLog(batch, puesto.id, { tipo: 'cambio', equipoId: item.id, ...retiradoDe(item), descripcion: `Se retira ${etiquetaEquipo(item)}: dado de baja.\nMotivo: ${motivo}` }));
    });
    return deshacerLote(lista.map(x => fotoBaja(x.item)), refs, 'dar de baja.');
  };

  // ── Cambiar el estado de varios equipos a la vez ──
  // Queda en la trazabilidad de cada uno, igual que al editarlo. `lista`: [{ item, puesto }].
  // Disponible es "libre en stock": quien está en un puesto en uso sale de él y queda anotado en la hoja.
  const cambiarEstado = async (lista, estado, motivo = '') => {
    const refs = [];
    const motivoTxt = motivo.trim() ? `\nMotivo del cambio de estado: ${motivo.trim()}` : '';
    await enLotes(lista, (batch, { item: e, puesto }) => {
      const vuelve = e.estado === 'De Baja';
      const sale = saleAlQuedar(estado, puesto);
      batch.update(doc(db, EQUIPOS_PATH, e.id), {
        ...(sale ? salirDelPuesto(e, estado) : {}),
        estado, estadoDesde: now(),
        ...(estado === 'En Uso' && e.condicion === 'Nuevo' ? { condicion: 'Usado' } : {}),
        ...(vuelve ? { fecha_baja: deleteField(), motivo_baja: deleteField() } : {}),
      });
      equipoLog(batch, e.id, `${vuelve ? 'Equipo reactivado tras una baja.' : sale ? `Retirado del puesto "${puesto.nombre}".` : 'Equipo modificado.'}${motivoTxt}`, { changes: [{ field: 'estado', from: e.estado ?? '', to: estado }] });
      if (sale) refs.push(puestoLog(batch, puesto.id, { tipo: 'cambio', equipoId: e.id, ...retiradoDe(e), descripcion: `Se retira ${etiquetaEquipo(e)} (queda ${estado}).${motivo.trim() ? `\nMotivo: ${motivo.trim()}` : ''}` }));
    });
    return deshacerLote(lista.map(x => fotoBaja(x.item)), refs, `cambiar el estado a ${estado}.`);
  };

  // Los que salieron de un puesto archivado antes de que eso les devolviera el mantenimiento (ver olvidadosPorArchivo)
  const incluirEnMantenimiento = async (items) => {
    await enLotes(items, (batch, e) => {
      batch.update(doc(db, EQUIPOS_PATH, e.id), vuelveAMantenimiento(e));
      equipoLog(batch, e.id, 'Vuelve a pedir mantenimiento: ya no está en un puesto archivado.');
    });
    return deshacerLote(items.map(foto), [], 'volver a pedir mantenimiento.');
  };

  // ── Reemplazar un equipo por otro ────────────
  // Equivale a "tachar" el componente viejo en la hoja de Excel y escribir el nuevo en su casilla.
  const reemplazarEquipo = async (puesto, viejo, nuevo, { estado, motivo }, origenNuevo = null) => {
    const batch = writeBatch(db);
    const motivoTxt = motivo?.trim() ? `\nMotivo: ${motivo.trim()}` : '';
    batch.update(doc(db, EQUIPOS_PATH, viejo.id), salirDelPuesto(viejo, estado));
    batch.update(doc(db, EQUIPOS_PATH, nuevo.id), entrarAlPuesto(nuevo, puesto, casillaDe(viejo)));
    equipoLog(batch, viejo.id, `Reemplazado en el puesto "${puesto.nombre}" por ${etiquetaEquipo(nuevo)}. Queda ${estado}.${motivoTxt}`);
    equipoLog(batch, nuevo.id, `Asignado al puesto "${puesto.nombre}" en reemplazo de ${etiquetaEquipo(viejo)}.${origenNuevo ? `\nVenía de "${origenNuevo.nombre}".` : ''}`);
    const refs = [puestoLog(batch, puesto.id, {
      tipo: 'cambio', equipoId: nuevo.id, reemplazaA: viejo.id, ...retiradoDe(viejo),
      descripcion: `${etiquetaEquipo(viejo)} se reemplaza por ${etiquetaEquipo(nuevo)}. El anterior queda ${estado}.${motivoTxt}`,
    })];
    if (origenNuevo) refs.push(puestoLog(batch, origenNuevo.id, { tipo: 'cambio', equipoId: nuevo.id, ...retiradoDe(nuevo), descripcion: `Sale ${etiquetaEquipo(nuevo)}: pasa a "${puesto.nombre}".` }));
    await batch.commit();
    return conDeshacer([foto(viejo), foto(nuevo)], refs, `reemplazar ${etiquetaEquipo(viejo)} por ${etiquetaEquipo(nuevo)}.`);
  };

  // ── Trasladar un equipo de un puesto a otro ──
  // Se hace desde el puesto de origen: el equipo sale tachado de su casilla allá
  // y entra en la misma casilla del destino. Una sola confirmación.
  const trasladarEquipo = async (origen, destino, equipo, motivo = '') => {
    const batch = writeBatch(db);
    const motivoTxt = motivo?.trim() ? `\nMotivo: ${motivo.trim()}` : '';
    batch.update(doc(db, EQUIPOS_PATH, equipo.id), entrarAlPuesto(equipo, destino, casillaDe(equipo)));
    equipoLog(batch, equipo.id, `Trasladado de "${origen.nombre}" a "${destino.nombre}".${motivoTxt}`);
    const refs = [
      puestoLog(batch, origen.id, { tipo: 'cambio', equipoId: equipo.id, ...retiradoDe(equipo), descripcion: `Sale ${etiquetaEquipo(equipo)}: pasa a "${destino.nombre}".${motivoTxt}` }),
      puestoLog(batch, destino.id, { tipo: 'cambio', equipoId: equipo.id, descripcion: `Llega ${etiquetaEquipo(equipo)} desde "${origen.nombre}".${motivoTxt}` }),
    ];
    const marca = quitarNoAplica(batch, destino, casillaDe(equipo));
    await batch.commit();
    return conDeshacer([foto(equipo)], refs, `trasladar ${etiquetaEquipo(equipo)} a "${destino.nombre}".`, marca);
  };

  // ── Mantenimiento, novedad o nota ────────────
  // Un preventivo también actualiza `ultimoMantenimiento` del equipo principal,
  // así la pantalla de Mantenimientos queda al día sin registrarlo dos veces.
  // El registro del puesto y el del equipo comparten `registroId`, para anularlos juntos.
  // Los dos caminos devuelven Deshacer.
  const deshacerRegistros = (refs, movidos) => async () => {
    const pasos = [...refs.map(r => b => b.delete(r)),
      ...movidos.map(({ id, antes }) => b => b.update(doc(db, EQUIPOS_PATH, id), { ultimoMantenimiento: antes ?? deleteField() }))];
    for (let i = 0; i < pasos.length; i += 450) {
      const batch = writeBatch(db);
      pasos.slice(i, i + 450).forEach(paso => paso(batch));
      await batch.commit();
    }
  };
  const moverUltimo = (batch, item, fechaTs) => {
    if (!vaEnCronograma(item) || fechaTs.toMillis() <= (item.ultimoMantenimiento?.toMillis?.() ?? 0)) return [];
    batch.update(doc(db, EQUIPOS_PATH, item.id), { ultimoMantenimiento: fechaTs });
    return [{ id: item.id, antes: item.ultimoMantenimiento }];
  };
  const conAntes = (item) => (item.ultimoMantenimiento ? { ultimoAntes: item.ultimoMantenimiento } : {});

  // `principal`: el equipo del registro. `desdeEquipo`: se registró en la ficha de ese equipo, así que
  // queda también en ella aunque sea una novedad, y la hoja del puesto dice de cuál es si no es el computador.
  const registrarEvento = async (puesto, { tipo, fecha, descripcion, reporta }, principal = null, { desdeEquipo = false } = {}) => {
    const batch = writeBatch(db);
    const fechaTs = fechaATimestamp(fecha);
    const refPuesto = doc(collection(db, PUESTOS_PATH, puesto.id, HISTORIAL));
    const registroId = refPuesto.id;
    const refs = [refPuesto];
    let movidos = [];
    batch.set(refPuesto, {
      responsable: user.nombre || user.email, tipo, fecha: fechaTs, descripcion: desdeEquipo ? enLaHojaDelPuesto(principal, descripcion) : descripcion.trim(), registroId,
      ...(reporta?.trim() ? { reporta: reporta.trim() } : {}),
      ...(principal && (desdeEquipo || tipo === 'preventivo' || tipo === 'correctivo') ? { equipoId: principal.id } : {}),
      timestamp: now(), user: user.email,
    });
    // En el equipo también queda con campos, para su hoja de vida (F-MAN-03)
    const estructurado = { tipo, fecha: fechaTs, descripcion: descripcion.trim(), responsable: user.nombre || user.email, registroId, puestoId: puesto.id, ...(reporta?.trim() ? { reporta: reporta.trim() } : {}) };
    if (principal && tipo === 'preventivo') {
      movidos = moverUltimo(batch, principal, fechaTs);
      refs.push(equipoLog(batch, principal.id, `Mantenimiento preventivo realizado (puesto "${puesto.nombre}").\n${descripcion.trim()}`, { ...estructurado, ...conAntes(principal) }));
    } else if (principal && tipo === 'correctivo') {
      refs.push(equipoLog(batch, principal.id, `Mantenimiento correctivo (puesto "${puesto.nombre}").\n${descripcion.trim()}`, estructurado));
    } else if (principal && desdeEquipo) {
      refs.push(equipoLog(batch, principal.id, `Novedad (puesto "${puesto.nombre}").\n${descripcion.trim()}`, estructurado));
    }
    await batch.commit();
    return deshacerRegistros(refs, movidos);
  };

  // ── Completar las hojas de los puestos ───────
  // Los registros hechos desde la ficha de un equipo antes de que quedaran también en la hoja de su puesto.
  const buscarFaltantes = async (items) => {
    const deEquipos = new Map(); const dePuestos = new Map(todos.filter(p => !p.eliminado).map(p => [p.id, []]));
    const snap = await getDocs(query(collectionGroup(db, HISTORIAL), where('timestamp', '>=', Timestamp.fromMillis(0))));
    snap.docs.forEach(d => {
      const duenio = d.ref.parent.parent;
      const mapa = duenio.parent.id === 'puestos' ? dePuestos : deEquipos;
      if (mapa === dePuestos && !mapa.has(duenio.id)) return;
      mapa.set(duenio.id, [...(mapa.get(duenio.id) ?? []), { id: d.id, ...d.data() }]);
    });
    const porItem = new Map(items.map(i => [i.id, i]));
    const porPuesto = new Map(todos.map(p => [p.id, p]));
    return faltantesEnPuestos(items, deEquipos, dePuestos).map(f => ({ registro: f.registro, equipo: porItem.get(f.equipoId), puesto: porPuesto.get(f.puestoId) }));
  };
  const completarHojas = async (lista) => {
    const refs = [];
    await enLotes(lista, (batch, { registro: h, equipo, puesto }) => {
      const registroId = h.registroId ?? h.id;
      refs.push([puestoLog(batch, puesto.id, {
        tipo: h.tipo, fecha: h.fecha ?? h.timestamp, descripcion: enLaHojaDelPuesto(equipo, h.descripcion), equipoId: equipo.id, registroId,
        responsable: h.responsable || h.user || '', ...(h.reporta ? { reporta: h.reporta } : {}),
      }), doc(db, EQUIPOS_PATH, equipo.id, HISTORIAL, h.id), h]);
      batch.update(doc(db, EQUIPOS_PATH, equipo.id, HISTORIAL, h.id), { registroId, puestoId: puesto.id });
    });
    return () => enLotes(refs, (batch, [enPuesto, enEquipo, h]) => {
      batch.delete(enPuesto);
      batch.update(enEquipo, { registroId: h.registroId ?? deleteField(), puestoId: deleteField() });
    });
  };

  // ── Mantenimiento preventivo de varios equipos a la vez ──
  // `lista`: [{ item, puesto }] (puesto = null si está en stock). Deja lo mismo que registrarlos
  // uno por uno; hasta 150 van en un solo lote: se guardan todos o ninguno.
  const registrarPreventivos = async (lista, { fecha, descripcion }) => {
    const LOTE = 150; // 3 escrituras por equipo; Firestore admite 500 por lote
    const fechaTs = fechaATimestamp(fecha);
    const desc = descripcion.trim();
    const refs = []; const movidos = [];
    for (let i = 0; i < lista.length; i += LOTE) {
      const batch = writeBatch(db);
      for (const { item, puesto } of lista.slice(i, i + LOTE)) {
        const registroId = doc(collection(db, EQUIPOS_PATH, item.id, HISTORIAL)).id;
        if (puesto) refs.push(puestoLog(batch, puesto.id, { tipo: 'preventivo', fecha: fechaTs, descripcion: desc, equipoId: item.id, registroId }));
        movidos.push(...moverUltimo(batch, item, fechaTs));
        refs.push(equipoLog(batch, item.id, `Mantenimiento preventivo realizado${puesto ? ` (puesto "${puesto.nombre}")` : ''}.\n${desc}`,
          { tipo: 'preventivo', fecha: fechaTs, descripcion: desc, responsable: user.nombre || user.email, registroId, ...(puesto ? { puestoId: puesto.id } : {}), ...conAntes(item) }));
      }
      await batch.commit();
    }
    return deshacerRegistros(refs, movidos);
  };

  // ── Anular un registro mal hecho ─────────────
  // No se borra: queda tachado con quién y por qué, en la hoja del puesto y en la del equipo.
  // Si era el último preventivo, el equipo vuelve a la fecha anterior (y a pedir mantenimiento si toca).
  // `equipo`: el del registro (o el principal del puesto); `puesto`: la hoja desde la que se anula, si hay.
  const anularRegistro = async (registro, motivo, { equipo = null, puesto = null } = {}) => {
    const leer = async (ruta, id) => (await getDocs(collection(db, ruta, id, HISTORIAL)))
      .docs.map(d => ({ id: d.id, ...d.data(), ruta: [ruta, id] }));
    // Los registros anteriores no guardaban el puesto: puede ser el actual o el que dice el texto
    const mencionado = /\(puesto "(.+?)"\)/.exec(registro.action ?? '')?.[1];
    const idsPuestos = new Set([puesto?.id, registro.puestoId, equipo?.puestoId, todos.find(p => p.nombre === mencionado)?.id].filter(Boolean));
    const delEquipo = equipo ? await leer(EQUIPOS_PATH, equipo.id) : [];
    const dePuestos = (await Promise.all([...idsPuestos].map(id => leer(PUESTOS_PATH, id)))).flat();
    // Un registro del puesto sin equipo es del computador que hay en él
    const suyos = dePuestos.filter(h => (h.equipoId ? h.equipoId === equipo?.id : h.ruta[1] === (puesto?.id ?? equipo?.puestoId)));

    const enPuesto = puesto ? suyos.concat(dePuestos).find(h => h.id === registro.id) : null;
    const enEquipo = puesto ? null : delEquipo.find(h => h.id === registro.id);
    const propio = enPuesto ?? enEquipo;
    if (!propio) throw new Error('El registro ya no existe');
    const gemelo = (puesto ? delEquipo : suyos).find(h => !h.anulado && esElMismo(h, propio));
    const anulados = [propio, gemelo].filter(Boolean);

    const batch = writeBatch(db);
    const refDe = (h) => doc(db, h.ruta[0], h.ruta[1], HISTORIAL, h.id);
    const anulado = { por: user.nombre || user.email, motivo: motivo.trim(), fecha: now() };
    anulados.forEach(h => batch.update(refDe(h), { anulado }));
    const antes = equipo?.ultimoMantenimiento;
    const ultimo = equipo && antes ? ultimoTrasAnular(antes, [...delEquipo, ...suyos], anulados) : undefined;
    if (ultimo !== undefined) batch.update(doc(db, EQUIPOS_PATH, equipo.id), { ultimoMantenimiento: ultimo ?? deleteField() });
    await batch.commit();
    return async () => {
      const b = writeBatch(db);
      anulados.forEach(h => b.update(refDe(h), { anulado: deleteField() }));
      if (ultimo !== undefined) b.update(doc(db, EQUIPOS_PATH, equipo.id), { ultimoMantenimiento: antes });
      await b.commit();
    };
  };

  // ── Importar las hojas de vida de Excel (una sola vez) ──
  // Recibe el resultado de prepararImportacion (utils/importarHojas.js) y lo
  // escribe en lotes. Los puestos van primero: si algo falla a mitad, la
  // pantalla ya los ve como importados y no deja repetir la importación.
  const importarHojas = async (resultado, onProgreso = () => {}) => {
    const ts = (iso) => (iso ? fechaATimestamp(iso) : null);
    const ops = [];
    const nuevos = new Map(resultado.crear.map(c => [c.codigo, doc(collection(db, EQUIPOS_PATH)).id]));
    const idDe = (ref) => (ref?.startsWith('nuevo:') ? nuevos.get(ref.slice(6)) : ref);
    const nombrePuesto = new Map(resultado.puestos.map(p => [p.id, p.data.nombre]));
    const conFechas = (cambios) => (cambios.ultimoMantenimiento
      ? { ...cambios, ultimoMantenimiento: ts(cambios.ultimoMantenimiento) } : cambios);

    for (const p of resultado.puestos) {
      ops.push(b => b.set(doc(db, PUESTOS_PATH, p.id), { ...p.data, createdAt: now(), addedByEmail: user.email }));
    }
    for (const c of resultado.crear) {
      ops.push(b => b.set(doc(db, EQUIPOS_PATH, nuevos.get(c.codigo)), {
        ...conFechas(c.data),
        ...(c.puestoId ? { puestoId: c.puestoId } : {}),
        fechaIngreso: now(), addedBy: user.uid, addedByEmail: user.email, createdAt: now(), estadoDesde: now(),
      }));
    }
    for (const [id, cambios] of resultado.actualizar) {
      ops.push(b => b.update(doc(db, EQUIPOS_PATH, id), conFechas(cambios)));
      if (cambios.puestoId) {
        ops.push(b => b.set(doc(collection(db, EQUIPOS_PATH, id, HISTORIAL)), {
          timestamp: now(), user: user.email, importado: true,
          action: `Asignado al puesto "${nombrePuesto.get(cambios.puestoId)}" al importar las hojas de vida.`,
        }));
      }
    }
    for (const p of resultado.puestos) {
      for (const { equipoRef, fecha, ...h } of p.historial) {
        ops.push(b => b.set(doc(collection(db, PUESTOS_PATH, p.id, HISTORIAL)), {
          ...h, fecha: ts(fecha), ...(equipoRef ? { equipoId: idDe(equipoRef) } : {}),
          timestamp: now(), user: user.email, importado: true,
        }));
      }
    }
    for (const h of resultado.historialEquipos) {
      const id = idDe(h.ref);
      for (const e of h.entradas) {
        ops.push(b => b.set(doc(collection(db, EQUIPOS_PATH, id, HISTORIAL)), {
          timestamp: ts(e.fecha) ?? now(), user: user.email, action: e.action, importado: true,
          tipo: e.tipo, fecha: ts(e.fecha), descripcion: e.descripcion, responsable: e.responsable,
          ...(e.reporta ? { reporta: e.reporta } : {}),
        }));
      }
    }

    const LOTE = 450; // Firestore admite 500 escrituras por lote
    const total = Math.ceil(ops.length / LOTE);
    for (let i = 0; i < total; i++) {
      const batch = writeBatch(db);
      ops.slice(i * LOTE, (i + 1) * LOTE).forEach(op => op(batch));
      await batch.commit();
      onProgreso(i + 1, total);
    }
  };

  // ── Eliminar un puesto ───────────────────────
  // No se borra: queda oculto (con su historial) para poder deshacer. Sus equipos
  // salen del puesto; los que estaban "En Uso" quedan Disponibles en stock.
  const eliminarPuesto = async (puesto, equiposDelPuesto = []) => {
    const batch = writeBatch(db);
    batch.update(doc(db, PUESTOS_PATH, puesto.id), { eliminado: true, eliminadoAt: now(), eliminadoPor: user.email });
    for (const e of equiposDelPuesto) {
      batch.update(doc(db, EQUIPOS_PATH, e.id), salirDelPuesto(e, e.estado === 'En Uso' ? 'Disponible' : e.estado));
      equipoLog(batch, e.id, `Sale del puesto "${puesto.nombre}": el puesto se eliminó.`);
    }
    const ref = puestoLog(batch, puesto.id, { tipo: 'nota', descripcion: 'Puesto eliminado.' });
    await batch.commit();
    return async () => {
      const b = writeBatch(db);
      b.update(doc(db, PUESTOS_PATH, puesto.id), { eliminado: deleteField(), eliminadoAt: deleteField(), eliminadoPor: deleteField() });
      for (const e of equiposDelPuesto) {
        const { id, ...antes } = foto(e);
        b.update(doc(db, EQUIPOS_PATH, id), Object.fromEntries(Object.entries(antes).map(([k, v]) => [k, v === undefined ? deleteField() : v])));
        equipoLog(b, id, `Vuelve al puesto "${puesto.nombre}": se deshizo la eliminación.`);
      }
      b.delete(ref);
      await b.commit();
    };
  };

  // ── Archivar / volver a usar ─────────────────
  // Archivar NO borra nada: el puesto sale de la lista y queda en "Archivados" con su hoja de
  // vida completa, y sus equipos se quedan dentro de ella (Disponibles, sin pedir mantenimiento).
  // Así, cuando el portátil se vuelve a usar, "Volver a usar" trae la misma hoja con su historial.
  const FOTO_PUESTO = ['noAplica', 'archivado', 'archivadoAt', 'archivadoPor', 'archivadoMotivo', 'archivadoPersonas', 'personas', 'correos'];
  const fotoPuesto = (p) => ({ id: p.id, ...Object.fromEntries(FOTO_PUESTO.map(k => [k, p[k]])) });
  const restaurar = (batch, ref, antes) =>
    batch.update(ref, Object.fromEntries(Object.entries(antes).map(([k, v]) => [k, v === undefined ? deleteField() : v])));
  const deshacerCambio = ({ equipos = [], puestos: ps = [], refs = [], que }) => async () => {
    const batch = writeBatch(db);
    for (const { id, ...antes } of equipos) { restaurar(batch, doc(db, EQUIPOS_PATH, id), antes); equipoLog(batch, id, `Se deshizo: ${que}`); }
    for (const { id, ...antes } of ps) restaurar(batch, doc(db, PUESTOS_PATH, id), antes);
    refs.forEach(r => batch.delete(r));
    await batch.commit();
  };

  // Marca el puesto como archivado y deja sus equipos en backup dentro de la hoja.
  const marcarArchivo = (batch, puesto, equiposDelPuesto, motivo, personasQueUsaban) => {
    const texto = (motivo ?? '').trim();
    batch.update(doc(db, PUESTOS_PATH, puesto.id), {
      archivado: true, archivadoAt: now(), archivadoPor: user.email,
      archivadoMotivo: texto || deleteField(), archivadoPersonas: nombresPersonas(personasQueUsaban) || deleteField(),
    });
    for (const e of equiposDelPuesto) {
      const c = {};
      if (e.estado === 'En Uso') { c.estado = 'Disponible'; c.estadoDesde = now(); }
      if (e.personaEncargada !== ENCARGADO_SIN_PUESTO) c.personaEncargada = ENCARGADO_SIN_PUESTO;
      if (CATEGORIAS_CON_MANTENIMIENTO.includes(e.categoria) && e.sinMantenimiento !== true) { c.sinMantenimiento = true; c.sinMantenimientoPorArchivo = true; }
      if (Object.keys(c).length) batch.update(doc(db, EQUIPOS_PATH, e.id), c);
      equipoLog(batch, e.id, `El puesto "${puesto.nombre}" se archivó: el equipo queda en backup dentro de su hoja de vida.`);
    }
    return puestoLog(batch, puesto.id, { tipo: 'nota', descripcion: `Puesto archivado${texto ? `: ${texto}` : '.'}` });
  };

  const archivarPuesto = async (puesto, equiposDelPuesto = [], motivo = '') => {
    const batch = writeBatch(db);
    const ref = marcarArchivo(batch, puesto, equiposDelPuesto, motivo, puesto.personas ?? []);
    await batch.commit();
    return deshacerCambio({ equipos: equiposDelPuesto.map(foto), puestos: [fotoPuesto(puesto)], refs: [ref], que: `archivar el puesto "${puesto.nombre}".` });
  };

  const reactivarPuesto = async (puesto, equiposDelPuesto = []) => {
    const batch = writeBatch(db);
    batch.update(doc(db, PUESTOS_PATH, puesto.id), {
      archivado: deleteField(), archivadoAt: deleteField(), archivadoPor: deleteField(), archivadoMotivo: deleteField(), archivadoPersonas: deleteField(),
    });
    for (const e of equiposDelPuesto) {
      const c = { personaEncargada: puesto.nombre, ...vuelveAMantenimiento(e) };
      if (e.estado === 'Disponible') { c.estado = 'En Uso'; c.estadoDesde = now(); }
      batch.update(doc(db, EQUIPOS_PATH, e.id), c);
      equipoLog(batch, e.id, `El puesto "${puesto.nombre}" volvió a usarse: el equipo sale del backup.`);
    }
    const ref = puestoLog(batch, puesto.id, { tipo: 'nota', descripcion: 'Puesto vuelto a usar.' });
    await batch.commit();
    return deshacerCambio({ equipos: equiposDelPuesto.map(foto), puestos: [fotoPuesto(puesto)], refs: [ref], que: `volver a usar el puesto "${puesto.nombre}".` });
  };

  // ── Pasar a otro puesto (la persona y lo que usaba) ──
  // Equivale a "pasarle a la hoja del nuevo portátil la persona y los periféricos": en un solo
  // paso los equipos y las personas elegidos salen de la hoja de origen y entran a la del destino,
  // y queda anotado en las DOS hojas. Si se pide, el puesto de origen queda archivado.
  // `equipos`: los que se van; `restantes`: los que se quedan en el origen (si se archiva, quedan en backup).
  const pasarAOtroPuesto = async (origen, destino, { equipos = [], personas = [], restantes = [], archivar = true, motivo = '' }) => {
    const batch = writeBatch(db);
    const motivoTxt = motivo?.trim() ? `\nMotivo: ${motivo.trim()}` : '';
    const refs = [];
    for (const e of equipos) {
      batch.update(doc(db, EQUIPOS_PATH, e.id), entrarAlPuesto(e, destino, casillaDe(e)));
      quitarNoAplica(batch, destino, casillaDe(e));
      equipoLog(batch, e.id, `Trasladado de "${origen.nombre}" a "${destino.nombre}".${motivoTxt}`);
      refs.push(puestoLog(batch, origen.id, { tipo: 'cambio', equipoId: e.id, ...retiradoDe(e), descripcion: `Sale ${etiquetaEquipo(e)}: pasa a "${destino.nombre}".${motivoTxt}` }));
      refs.push(puestoLog(batch, destino.id, { tipo: 'cambio', equipoId: e.id, descripcion: `Llega ${etiquetaEquipo(e)} desde "${origen.nombre}".${motivoTxt}` }));
    }
    if (personas.length) {
      const m = moverPersonas(origen.personas, destino.personas, personas);
      batch.update(doc(db, PUESTOS_PATH, origen.id), { personas: m.origen, correos: m.correosOrigen });
      batch.update(doc(db, PUESTOS_PATH, destino.id), { personas: m.destino, correos: m.correosDestino });
      const quienes = nombresPersonas(personas);
      refs.push(puestoLog(batch, origen.id, { tipo: 'cambio', descripcion: `Sale ${quienes}: pasa a "${destino.nombre}".${motivoTxt}` }));
      refs.push(puestoLog(batch, destino.id, { tipo: 'cambio', descripcion: `Llega ${quienes} desde "${origen.nombre}".${motivoTxt}` }));
    }
    if (archivar) {
      const porque = `Pasó a "${destino.nombre}".${motivo?.trim() ? ` ${motivo.trim()}` : ''}`;
      refs.push(marcarArchivo(batch, origen, restantes, porque, origen.personas ?? []));
    }
    await batch.commit();
    return deshacerCambio({
      equipos: [...equipos, ...(archivar ? restantes : [])].map(foto),
      puestos: [fotoPuesto(origen), fotoPuesto(destino)], refs, que: `pasar de "${origen.nombre}" a "${destino.nombre}".`,
    });
  };

  return { puestos, archivados, eliminados, hayImportados, incluirEnMantenimiento, loading, archivarPuesto, reactivarPuesto, pasarAOtroPuesto, eliminarPuesto, savePuesto, marcarNoAplica, buscarFaltantes, completarHojas, asignarEquipo, asignarVarios, darDeBaja, cambiarEstado, retirarEquipo, reemplazarEquipo, trasladarEquipo, registrarEvento, registrarPreventivos, anularRegistro, importarHojas };
};

// Historial en vivo de un puesto, más reciente primero.
export const usePuestoHistorial = (db, puestoId) => {
  const [historial, setHistorial] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setHistorial([]);
    if (!db || !puestoId) { setLoading(false); return undefined; }
    setLoading(true);
    return escuchar(collection(db, PUESTOS_PATH, puestoId, HISTORIAL),
      snap => {
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        rows.sort(recientesPrimero);
        setHistorial(rows);
        setLoading(false);
      });
  }, [db, puestoId]);
  return { historial, loading };
};

export default usePuestos;
