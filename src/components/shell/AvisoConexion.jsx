import { WifiOff, RotateCcw } from 'lucide-react';
import useConexion, { reintentar } from '../../hooks/useConexion';

// Franja arriba de la pantalla: sin conexión, o algo no se pudo leer. Sin esto, una lista que no
// cargó parecería una lista vacía.
const AvisoConexion = () => {
  const { sinRed, falla } = useConexion();
  if (!sinRed && !falla) return null;
  return (
    <div role="alert" className="relative z-20 bg-amber-50 border-b border-amber-200 text-amber-900">
      <div className="max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-2 min-h-11 flex items-center gap-3 text-sm">
        <WifiOff size={16} className="flex-shrink-0" aria-hidden="true" />
        <p className="flex-1 min-w-0 text-pretty">
          <span className="font-semibold">{sinRed ? 'Sin conexión.' : 'No pudimos cargar todos los datos.'}</span>{' '}
          {sinRed ? 'Lo que ves puede no estar al día. No cierres la página si estás guardando algo.' : 'Lo que falta sigue en “Cargando…”.'}
        </p>
        {!sinRed && (
          <button type="button" onClick={reintentar}
            className="flex-shrink-0 flex items-center gap-1.5 h-11 raton:h-8 px-3 rounded-lg bg-white border border-amber-300 font-semibold hover:bg-amber-100 transition-colors">
            <RotateCcw size={13} aria-hidden="true" /> Reintentar
          </button>
        )}
      </div>
    </div>
  );
};

export default AvisoConexion;
