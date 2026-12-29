// ─────────────────────────────────────────────
//  src/hooks/useInventory.js
//  Toda la lógica de Firestore en un solo hook:
//  lectura en tiempo real + CRUD de equipos.
//  Dar de baja y cambiar de estado van en usePuestos: también tocan la hoja del puesto.
// ─────────────────────────────────────────────

import { useState, useEffect } from 'react';
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteField,
  query, Timestamp, writeBatch,
} from 'firebase/firestore';
import { escuchar } from './useConexion';
import { EQUIPOS_PATH, EQUIPOS_ELIMINADOS_PATH } from '../config/firebase';
import { formatFecha, fechaDeISO, diaDeTimestamp, isoDeTimestamp } from '../utils/format';
import { vaEnCronograma } from '../utils/maintenance';

const HISTORIAL = 'historial';

const useInventory = (db, user) => {
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(true);

  // ── Suscripción en tiempo real ───────────────
  useEffect(() => {
    if (!db) return undefined;
    const q = query(collection(db, EQUIPOS_PATH));
    return escuchar(q, snapshot => {
      setItems(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
  }, [db]);

  // ── Crear / Editar equipo ────────────────────
  // La primera entrada ("Equipo creado…") no se escribe en el historial:
  // se sintetiza en la UI a partir de createdAt/addedByEmail. Esto deja
  // que un Auxiliar cree equipos sin necesitar permiso de escritura en historial
  // (reservado a Administrador para ediciones, bajas y notas reales).
  const saveItem = async (itemData, motivoEstado) => {
    // Al editar llega solo lo que se cambió (ver soloCambios en utils/historial.js)
    const { id, ...data } = itemData;

    // Un equipo deja de considerarse "Nuevo" en cuanto se asigna a alguien,
    // aunque luego vuelva a quedar "Disponible" (ej. renuncia de un colaborador).
    const usado = (final) => { if (final.estado === 'En Uso' && final.condicion === 'Nuevo') data.condicion = 'Usado'; };

    if (id) {
      if (Object.keys(data).length === 0) return itemData;
      // El historial legado (si el equipo aún lo tiene embebido) llega en `data`
      // porque el formulario parte de una copia de currentItem — nunca debe
      // volver a escribirse ni entrar en el diff, solo vive de forma pasiva.
      delete data.history;
      // El puesto y su casilla se cambian solo desde Puestos (Trasladar, Retirar…): el formulario
      // trae una copia que puede estar vieja y no debe devolver el equipo a donde estaba.
      delete data.puestoId;
      delete data.casilla;

      const ref      = doc(db, EQUIPOS_PATH, id);
      const snap     = await getDoc(ref);
      const oldData  = snap.data();
      usado({ ...oldData, ...data });
      const changes  = [];

      for (const key in data) {
        const oldVal = oldData[key];
        const newVal = data[key];
        if (newVal instanceof Timestamp && oldVal instanceof Timestamp) {
          // Las fechas del formulario son días: el mismo día no es un cambio, aunque la hora guardada sea otra
          if (key === 'fechaIngreso' && isoDeTimestamp(newVal) === isoDeTimestamp(oldVal)) data[key] = oldVal;
          else if (!newVal.isEqual(oldVal))
            changes.push({ field: key, from: formatFecha(diaDeTimestamp(oldVal)), to: formatFecha(diaDeTimestamp(newVal)) });
        } else if ((newVal ?? '') !== (oldVal ?? '')) {
          changes.push({ field: key, from: oldVal ?? '', to: newVal ?? '' });
        }
      }

      let action = 'Equipo modificado.';
      if (motivoEstado?.trim() && changes.some(c => c.field === 'estado')) {
        action += `\nMotivo del cambio de estado: ${motivoEstado.trim()}`;
      }
      // Fecha desde la que el equipo está en su estado actual (alimenta la alerta de estancados)
      if (changes.some(c => c.field === 'estado')) data.estadoDesde = Timestamp.now();
      // Reactivar un equipo dado de baja: la fecha y el motivo de la baja ya no aplican
      if (oldData.estado === 'De Baja' && data.estado && data.estado !== 'De Baja') {
        data.fecha_baja = deleteField();
        data.motivo_baja = deleteField();
        action = action.replace('Equipo modificado.', 'Equipo reactivado tras una baja.');
      }
      // Si alguien decide a mano si pide mantenimiento, ya no depende de que su puesto esté archivado
      if ('sinMantenimiento' in data && oldData.sinMantenimientoPorArchivo) data.sinMantenimientoPorArchivo = deleteField();
      await updateDoc(ref, data);
      if (changes.length > 0) {
        const entry = { timestamp: Timestamp.now(), user: user.email, action, changes };
        await addDoc(collection(db, EQUIPOS_PATH, id, HISTORIAL), entry);
      }
    } else {
      usado(data);
      const ref = await addDoc(collection(db, EQUIPOS_PATH), {
        ...data,
        addedBy: user.uid,
        addedByEmail: user.email,
        createdAt: Timestamp.now(),
        estadoDesde: Timestamp.now(),
      });
      return { ...data, id: ref.id };
    }
    return itemData;
  };

  // ── Agregar nota (no toca observaciones) ─────
  const addNote = async (id, note) => {
    const entry = { timestamp: Timestamp.now(), user: user.email, action: `Nota: ${note}` };
    await addDoc(collection(db, EQUIPOS_PATH, id, HISTORIAL), entry);
  };

  // ── Registrar en la hoja de vida del equipo (F-MAN-03) ──
  // Mantenimiento, novedad o nota con fecha propia. Se guarda con campos
  // (tipo, fecha, descripción…) para armar el formato, y con `action` para la trazabilidad.
  // Devuelve Deshacer: borra el registro y le devuelve su último mantenimiento.
  const registrarEvento = async (equipo, { tipo, fecha, descripcion, reporta }) => {
    const [y, m, d] = fecha.split('-').map(Number);
    const fechaTs = Timestamp.fromDate(new Date(y, m - 1, d, 12));
    const desc = descripcion.trim();
    const etiqueta = { preventivo: 'Mantenimiento preventivo', correctivo: 'Mantenimiento correctivo', novedad: 'Novedad', nota: 'Nota' }[tipo];
    const batch = writeBatch(db);
    const refEquipo = doc(db, EQUIPOS_PATH, equipo.id);
    const registro = doc(collection(db, EQUIPOS_PATH, equipo.id, HISTORIAL));
    const antes = equipo.ultimoMantenimiento;
    const mueve = tipo === 'preventivo' && vaEnCronograma(equipo) && fechaTs.toMillis() > (antes?.toMillis?.() ?? 0);
    batch.set(registro, {
      timestamp: Timestamp.now(), user: user.email, ...(tipo === 'preventivo' && antes ? { ultimoAntes: antes } : {}),
      tipo, fecha: fechaTs, descripcion: desc, responsable: user.nombre || user.email,
      ...(reporta?.trim() ? { reporta: reporta.trim() } : {}),
      action: `${etiqueta} (${formatFecha(fechaTs.toDate())}).\n${desc}${reporta?.trim() ? `\nReporta: ${reporta.trim()}` : ''}`,
    });
    if (mueve) batch.update(refEquipo, { ultimoMantenimiento: fechaTs });
    await batch.commit();
    return async () => {
      const b = writeBatch(db);
      b.delete(registro);
      if (mueve) b.update(refEquipo, { ultimoMantenimiento: antes ?? deleteField() });
      await b.commit();
    };
  };

  // ── Completar cargadores (desde Observaciones) ──
  // Recibe [{ id, nombre, cargador }]. Cada equipo recibe su cargador y queda anotado en su historial.
  const completarCargadores = async (lista) => {
    const BATCH_SIZE = 200; // 2 escrituras por equipo
    for (let i = 0; i < lista.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      lista.slice(i, i + BATCH_SIZE).forEach(({ id, cargador }) => {
        batch.update(doc(db, EQUIPOS_PATH, id), { cargador });
        batch.set(doc(collection(db, EQUIPOS_PATH, id, HISTORIAL)), {
          timestamp: Timestamp.now(), user: user.email,
          action: `Cargador ${cargador} anotado en su casilla (estaba en Observaciones).`,
        });
      });
      await batch.commit();
    }
    return lista.length;
  };

  // ── Importar desde Excel ─────────────────────
  // `nuevos`: filas para crear. `actualizar`: [{ existente, cambios }] (ver utils/importar.js).
  // Va por lotes: si uno falla, los anteriores quedan guardados y ya salen como existentes al reintentar.
  // `hecho`: { creados, actualizados }, lo que ya quedó guardado. Si un intento falla a la mitad, el siguiente
  // sigue sumando ahí. Devuelve Deshacer, que quita todo lo de esa lista.
  const importItems = async ({ nuevos, actualizar }, hecho = { creados: [], actualizados: [] }) => {
    const LOTE = 200; // 2 escrituras por fila (equipo + historial); Firestore admite 500 por lote
    const enLotes = async (lista, escribir, guardado = () => {}) => {
      for (let i = 0; i < lista.length; i += LOTE) {
        const batch = writeBatch(db);
        const parte = lista.slice(i, i + LOTE);
        const escritos = parte.map(x => escribir(batch, x));
        await batch.commit();
        guardado(parte, escritos);
      }
    };
    const log = (batch, id, entry) => {
      const ref = doc(collection(db, EQUIPOS_PATH, id, HISTORIAL));
      batch.set(ref, { timestamp: Timestamp.now(), user: user.email, ...entry });
      return ref;
    };
    const valor = (k, v) => (k === 'fechaIngreso' ? Timestamp.fromDate(fechaDeISO(v)) : v);
    await enLotes(nuevos, (batch, fila) => {
      const ref = doc(collection(db, EQUIPOS_PATH));
      batch.set(ref, {
        ...fila, fechaIngreso: valor('fechaIngreso', fila.fechaIngreso),
        addedBy: user.uid, addedByEmail: user.email, createdAt: Timestamp.now(), estadoDesde: Timestamp.now(),
      });
      return [ref, log(batch, ref.id, { action: 'Equipo importado desde Excel.' })];
    }, (_, refs) => hecho.creados.push(...refs));
    await enLotes(actualizar, (batch, { existente, cambios }) => {
      batch.update(doc(db, EQUIPOS_PATH, existente.id), {
        ...Object.fromEntries(cambios.map(c => [c.field, valor(c.field, c.to)])),
        ...(cambios.some(c => c.field === 'estado') ? { estadoDesde: Timestamp.now() } : {}),
      });
      log(batch, existente.id, { action: 'Equipo actualizado desde Excel.', changes: cambios });
    }, (parte) => hecho.actualizados.push(...parte));
    const { creados, actualizados } = hecho;
    return async () => {
      await enLotes(creados, (batch, refs) => refs.forEach(r => batch.delete(r)));
      await enLotes(actualizados, (batch, { existente, cambios }) => {
        const campos = cambios.map(c => c.field);
        if (campos.includes('estado')) campos.push('estadoDesde');
        batch.update(doc(db, EQUIPOS_PATH, existente.id), Object.fromEntries(campos.map(k => [k, existente[k] ?? deleteField()])));
        log(batch, existente.id, { action: 'Se deshizo: actualizar desde Excel.' });
      });
    };
  };

  // ── Eliminar (queda registro en equipos_eliminados) ──
  // El equipo, su constancia y su historial van en el mismo lote: se elimina todo o nada.
  // Devuelve una copia (datos + historial) para poder deshacer con restoreItem.
  const POR_LOTE = 450; // Firestore admite 500 escrituras por lote
  const deleteItem = async (id) => {
    const ref  = doc(db, EQUIPOS_PATH, id);
    const [snap, historial] = await Promise.all([getDoc(ref), getDocs(collection(db, EQUIPOS_PATH, id, HISTORIAL))]);
    if (!snap.exists()) return null;
    const data = snap.data();
    const constancia = doc(collection(db, EQUIPOS_ELIMINADOS_PATH));
    const batch = writeBatch(db);
    batch.set(constancia, { ...data, originalId: id, deletedBy: user.email, deletedAt: Timestamp.now() });
    batch.delete(ref);
    const refs = historial.docs.map(d => doc(db, EQUIPOS_PATH, id, HISTORIAL, d.id));
    refs.slice(0, POR_LOTE).forEach(r => batch.delete(r));
    await batch.commit();
    for (let i = POR_LOTE; i < refs.length; i += POR_LOTE) {
      const resto = writeBatch(db);
      refs.slice(i, i + POR_LOTE).forEach(r => resto.delete(r));
      await resto.commit();
    }
    return { id, data, history: historial.docs.map(d => ({ id: d.id, datos: d.data() })), tombstoneId: constancia.id };
  };

  // ── Deshacer eliminar: vuelve el equipo con su mismo id e historial ──
  const restoreItem = async (backup) => {
    if (!backup) return;
    const { id, data, history, tombstoneId } = backup;
    const entrada = (batch, h) => batch.set(doc(db, EQUIPOS_PATH, id, HISTORIAL, h.id), h.datos);
    const batch = writeBatch(db);
    batch.set(doc(db, EQUIPOS_PATH, id), data);
    batch.set(doc(collection(db, EQUIPOS_PATH, id, HISTORIAL)), { timestamp: Timestamp.now(), user: user.email, action: 'Equipo restaurado tras eliminarse por error.' });
    batch.delete(doc(db, EQUIPOS_ELIMINADOS_PATH, tombstoneId));
    history.slice(0, POR_LOTE).forEach(h => entrada(batch, h));
    await batch.commit();
    for (let i = POR_LOTE; i < history.length; i += POR_LOTE) {
      const resto = writeBatch(db);
      history.slice(i, i + POR_LOTE).forEach(h => entrada(resto, h));
      await resto.commit();
    }
  };

  return { items, loading, saveItem, deleteItem, restoreItem, importItems, addNote, registrarEvento, completarCargadores };
};

export default useInventory;
