// ─────────────────────────────────────────────
//  Historial en tiempo real de un equipo, leído desde su
//  subcolección `historial` (ver useInventory.js para el porqué).
// ─────────────────────────────────────────────

import { useEffect, useState } from 'react';
import { collection } from 'firebase/firestore';
import { escuchar } from './useConexion';
import { EQUIPOS_PATH } from '../config/firebase';

const useEquipoHistorial = (db, equipoId) => {
  const [historial, setHistorial] = useState([]);

  useEffect(() => {
    setHistorial([]);
    if (!db || !equipoId) return undefined;
    return escuchar(collection(db, EQUIPOS_PATH, equipoId, 'historial'),
      snap => setHistorial(snap.docs.map(d => ({ ...d.data(), id: d.id }))));
  }, [db, equipoId]);

  return historial;
};

export default useEquipoHistorial;
