// ¿Se cumple esta media query? Para no pintar dos veces lo que solo se ve en un tamaño de pantalla.
import { useCallback, useSyncExternalStore } from 'react';

const useMedia = (consulta) => {
  const suscribir = useCallback((f) => {
    const m = window.matchMedia(consulta);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return useSyncExternalStore(suscribir, () => window.matchMedia(consulta).matches);
};

export default useMedia;
