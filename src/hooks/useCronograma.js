// Preventivos registrados en los equipos y en los puestos, en vivo, para el cronograma
// (F-MAN-01). Solo se leen los registros de tipo preventivo, y solo con la vista abierta.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, query, updateDoc, where } from 'firebase/firestore';
import { escuchar } from './useConexion';
import { EQUIPOS_PATH, PUESTOS_PATH } from '../config/firebase';
import { candidatosCronograma, eventosPorEquipo, filasCronograma } from '../utils/cronograma';

const VACIO = { equipos: new Map(), puestos: new Map() };

const useCronograma = (db, { items, puestos, anio }) => {
  const [leido, setLeido] = useState(VACIO);
  const [loading, setLoading] = useState(true);
  const [incompleto, setIncompleto] = useState(false);

  const idsEquipos = useMemo(() => candidatosCronograma(items, anio).map(i => i.id).sort().join('|'), [items, anio]);
  const idsPuestos = useMemo(() => puestos.map(p => p.id).sort().join('|'), [puestos]);

  useEffect(() => {
    if (!db) return undefined;
    const datos = { equipos: new Map(), puestos: new Map() };
    const fuentes = [
      ...idsEquipos.split('|').filter(Boolean).map(id => ['equipos', EQUIPOS_PATH, id]),
      ...idsPuestos.split('|').filter(Boolean).map(id => ['puestos', PUESTOS_PATH, id]),
    ];
    const faltan = new Set(fuentes.map((_, i) => i));
    let espera = null; const fallidos = new Set();
    setLoading(true); setIncompleto(false);
    // Llegan muchas respuestas seguidas: se pintan juntas
    const avisar = (i) => {
      faltan.delete(i);
      clearTimeout(espera);
      espera = setTimeout(() => {
        if (faltan.size) return;
        setLeido({ ...datos }); setIncompleto(fallidos.size > 0); setLoading(false);
      }, 40);
    };
    const bajas = fuentes.map(([tipo, ruta, id], i) => escuchar(
      query(collection(db, ruta, id, 'historial'), where('tipo', '==', 'preventivo')),
      snap => { datos[tipo].set(id, snap.docs.map(d => d.data())); fallidos.delete(i); avisar(i); },
      () => { fallidos.add(i); avisar(i); },
    ));
    if (!fuentes.length) setLoading(false);
    return () => { clearTimeout(espera); bajas.forEach(b => b()); };
  }, [db, idsEquipos, idsPuestos]);

  const eventos = useMemo(() => eventosPorEquipo(items, leido.equipos, leido.puestos), [items, leido]);
  const filas = useMemo(() => filasCronograma({ items, puestos, eventos, anio }), [items, puestos, eventos, anio]);

  const guardarPlan = (item, plan) => updateDoc(doc(db, EQUIPOS_PATH, item.id), { [`cronograma.${anio}.plan`]: plan });

  return { filas, loading, incompleto, guardarPlan };
};

export default useCronograma;
