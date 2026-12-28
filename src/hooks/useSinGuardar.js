// ─────────────────────────────────────────────
//  Lo escrito y sin guardar no se pierde sin avisar.
//  - useSinGuardar(si): mientras sea true, el navegador pregunta antes de recargar o cerrar.
//  - useBorrador(clave, vacio): texto o archivos a medio escribir, uno por clave (por ticket).
//    Sigue ahí al cambiar de ticket o de sección; se borra al enviarlo o al cerrar sesión.
// ─────────────────────────────────────────────

import { useCallback, useEffect, useState } from 'react';

const pendientes = new Set();
const borradores = new Map();
const avisar = (e) => { e.preventDefault(); e.returnValue = ''; };
const revisar = () => {
  window.removeEventListener('beforeunload', avisar);
  if (pendientes.size || borradores.size) window.addEventListener('beforeunload', avisar);
};

export const useSinGuardar = (si) => {
  useEffect(() => {
    if (!si) return undefined;
    const yo = {};
    pendientes.add(yo); revisar();
    return () => { pendientes.delete(yo); revisar(); };
  }, [si]);
};

const guardar = (clave, valor, vacio) => {
  const hay = Array.isArray(valor) ? valor.length > 0 : typeof valor === 'string' ? valor.trim() !== '' : valor !== vacio;
  if (hay) borradores.set(clave, valor); else borradores.delete(clave);
  revisar();
};

// La clave no cambia mientras el componente está montado: quien lo usa lleva key={clave}.
export const useBorrador = (clave, vacio) => {
  const [valor, setValor] = useState(() => (clave && borradores.get(clave)) ?? vacio);
  const cambiar = useCallback((v) => { if (clave) guardar(clave, v, vacio); setValor(v); }, [clave, vacio]);
  return [valor, cambiar];
};
export const olvidarBorradores = () => { borradores.clear(); revisar(); };
