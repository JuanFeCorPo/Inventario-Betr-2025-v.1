import { useSyncExternalStore } from 'react';

// Aviso breve de resultado ("Equipo guardado"), con una acción opcional (Deshacer).
// Es uno solo para toda la app: sigue a la vista al cambiar de sección. Lo pinta <Avisos />
// (components/ui), que también lleva el tiempo y lo detiene mientras se mira o se usa.
let actual = null;
const oyentes = new Set();
const poner = (t) => { actual = t; oyentes.forEach(f => f()); };
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };

const dismiss = () => poner(null);
// Con acción, al menos 10 s: hay que leer, decidir y llegar al botón
const show = (message, { action, ms = 5000 } = {}) =>
  poner({ id: `${Date.now()}-${Math.random()}`, message, action, ms: action ? Math.max(ms, 10000) : ms });

const useToast = () => ({ show, dismiss });
export const useToastActual = () => useSyncExternalStore(suscribir, () => actual);

export default useToast;
