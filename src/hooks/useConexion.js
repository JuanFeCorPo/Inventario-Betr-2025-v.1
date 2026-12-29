// ─────────────────────────────────────────────
//  Lecturas en vivo y estado de la conexión.
//  `escuchar` reemplaza a onSnapshot: si la lectura falla o no hay red, no entrega una lista vacía
//  (la app diría "todo al día" sin saberlo). La pantalla sigue en "cargando" y <AvisoConexion />
//  lo explica y deja reintentar.
// ─────────────────────────────────────────────

import { useSyncExternalStore } from 'react';
import { onSnapshot } from 'firebase/firestore';

const fallas = new Map(); // lectura sin datos → cómo volver a pedirla
const oyentes = new Set();
const leerEstado = () => ({ sinRed: typeof navigator !== 'undefined' && navigator.onLine === false, falla: fallas.size > 0 });
let estado = leerEstado();
const avisar = () => {
  const nuevo = leerEstado();
  if (nuevo.sinRed === estado.sinRed && nuevo.falla === estado.falla) return;
  estado = nuevo;
  oyentes.forEach(f => f());
};

export const reintentar = () => { [...fallas.values()].forEach(abrir => abrir()); };

if (typeof window !== 'undefined') {
  window.addEventListener('offline', avisar);
  window.addEventListener('online', () => { avisar(); reintentar(); });
}

// Sirve para una consulta o para un solo documento.
// `alFallo` (opcional): para quien junta muchas lecturas y no puede quedarse esperando una.
export const escuchar = (consulta, alDatos, alFallo) => {
  const yo = {};
  let soltar = () => {};
  let cerrada = false;
  let llego = false;
  let espera = null;
  const fallo = () => {
    if (cerrada) return;
    fallas.set(yo, abrir); avisar();
    alFallo?.();
  };
  const abrir = () => {
    soltar();
    clearTimeout(espera);
    llego = false;
    soltar = onSnapshot(consulta, { includeMetadataChanges: true }, (snap) => {
      // Sin red, Firestore responde "vacío" con lo que tiene guardado: eso no es una respuesta
      // (con red puede llegar un instante antes que la del servidor: se le da tiempo)
      if (!llego && snap.metadata.fromCache && (snap.empty ?? !snap.exists())) { clearTimeout(espera); espera = setTimeout(fallo, 2500); return; }
      clearTimeout(espera);
      if (fallas.delete(yo)) avisar();
      if (llego && snap.docChanges?.().length === 0) return; // solo cambió si ya estaba sincronizado
      llego = true;
      alDatos(snap);
    }, (e) => { console.error('No se pudo leer:', e); fallo(); });
  };
  abrir();
  return () => { cerrada = true; clearTimeout(espera); soltar(); if (fallas.delete(yo)) avisar(); };
};

const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
const useConexion = () => useSyncExternalStore(suscribir, () => estado);

export default useConexion;
