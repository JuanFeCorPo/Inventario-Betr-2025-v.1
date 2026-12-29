import { useState, useRef, useCallback } from 'react';

// Ejecuta una acción de un formulario (guardar, dar de baja, eliminar…) con las
// tres garantías que antes faltaban: no se puede lanzar dos veces (doble clic o
// doble Enter), un fallo nunca deja el botón "trabajando" para siempre, y el
// error queda a la vista para mostrarlo dentro del modal.
const MENSAJE_POR_DEFECTO = 'No se pudo completar la acción. Revisa tu conexión e inténtalo de nuevo.';

// Sin red, Firestore no falla: espera. Sin este aviso el formulario se queda en "Guardando…" sin explicar nada.
const MENSAJE_LENTO = 'Está tardando más de lo normal: la conexión puede estar caída. Se guardará cuando vuelva. Puedes cerrar esta ventana, pero no la página.';
const LENTO_MS = 8000;

const useAsyncAction = () => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);

  // Devuelve true si la acción terminó bien, false si falló o ya estaba en curso.
  const run = useCallback(async (action, mensaje = MENSAJE_POR_DEFECTO) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError('');
    const lento = setTimeout(() => setError(MENSAJE_LENTO), LENTO_MS);
    try {
      await action();
      clearTimeout(lento);
      setError('');
      return true;
    } catch (err) {
      console.error(err);
      setError(err?.paraPersona ?? mensaje); // el error puede traer su propia explicación
      return false;
    } finally {
      clearTimeout(lento);
      running.current = false;
      setBusy(false);
    }
  }, []);

  const reset = useCallback(() => { setBusy(false); setError(''); running.current = false; }, []);

  return { busy, error, run, reset };
};

export default useAsyncAction;
