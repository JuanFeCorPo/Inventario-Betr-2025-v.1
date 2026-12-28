// ─────────────────────────────────────────────
//  Archivos que la persona va a adjuntar a un mensaje o ticket: los prepara
//  (reduce las fotos, valida tipo y peso) y lleva la lista con su error.
//  El límite es de 5 MB por mensaje y 3 archivos (utils/adjuntos.js).
// ─────────────────────────────────────────────

import { useCallback, useRef, useState } from 'react';
import { useBorrador } from './useSinGuardar';
import { prepararArchivo, errorDeConjunto } from '../utils/adjuntos';

const VACIO = [];
// `borrador`: clave para que los archivos sigan ahí al cambiar de ticket (ver useSinGuardar)
const useAdjuntos = (borrador = null) => {
  const [archivos, setArchivos] = useBorrador(borrador && `${borrador}:archivos`, VACIO);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const actual = useRef([]);
  actual.current = archivos;

  const agregar = useCallback(async (lista) => {
    setError('');
    setProcesando(true);
    const nuevos = [];
    let aviso = '';
    for (const f of Array.from(lista ?? [])) {
      try { nuevos.push(await prepararArchivo(f)); } catch (e) { aviso = aviso || e.message; }
    }
    const unidos = [...actual.current, ...nuevos];
    const excede = errorDeConjunto(unidos);
    if (excede) setError(excede);
    else { setArchivos(unidos); setError(aviso); }
    setProcesando(false);
  }, [setArchivos]);

  const quitar = useCallback((id) => { setArchivos(actual.current.filter(a => a.id !== id)); setError(''); }, [setArchivos]);
  const limpiar = useCallback(() => { setArchivos(VACIO); setError(''); }, [setArchivos]);

  return { archivos, procesando, error, agregar, quitar, limpiar };
};

export default useAdjuntos;
