// ─────────────────────────────────────────────
//  src/hooks/useDismissedAlerts.js
//  Alertas descartadas, compartidas entre todos los usuarios vía Firestore
//  (ver src/utils/dismissedAlerts.js para cuándo vuelven a aparecer).
// ─────────────────────────────────────────────

import { useState, useEffect } from 'react';
import { collection, doc, onSnapshot, setDoc, Timestamp } from 'firebase/firestore';
import { DISMISSED_ALERTS_PATH } from '../config/firebase';

const useDismissedAlerts = (db, user) => {
  const [dismissedMap, setDismissedMap] = useState({});

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      collection(db, DISMISSED_ALERTS_PATH),
      snap => {
        const next = {};
        snap.docs.forEach(d => { next[d.id] = { en: d.data().dismissedAt?.toMillis?.() ?? 0, cantidad: d.data().cantidad ?? null }; });
        setDismissedMap(next);
      },
      () => {},
    );
    return unsub;
  }, [db]);

  // Volver a mostrarla. Las reglas no dejan borrar el documento: se vence su fecha.
  const mostrarAlerta = (alerta) => setDoc(doc(db, DISMISSED_ALERTS_PATH, alerta.id), {
    dismissedAt: Timestamp.fromMillis(0), dismissedBy: user?.email ?? '', cantidad: 0,
  });

  const dismissAlert = async (alerta) => {
    await setDoc(doc(db, DISMISSED_ALERTS_PATH, alerta.id), {
      dismissedAt: Timestamp.now(),
      dismissedBy: user?.email ?? '',
      cantidad: alerta.cantidad ?? 0,
    });
  };

  return { dismissedMap, dismissAlert, mostrarAlerta };
};

export default useDismissedAlerts;
