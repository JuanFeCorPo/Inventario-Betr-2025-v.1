import { WifiOff } from 'lucide-react';

// Hay sesión iniciada, pero no se pudo leer el perfil (sin red o Firestore no responde).
// No se manda al login: volver a escribir la clave no lo arregla.
const PerfilErrorScreen = ({ onLogout }) => (
  <main className="min-h-screen bg-nav-tech flex flex-col justify-center items-center text-white p-8 text-center">
    <WifiOff className="text-brand-amber mb-5" size={40} strokeWidth={1.5} aria-hidden="true" />
    <h1 className="text-2xl font-bold mb-2">No pudimos cargar tu cuenta</h1>
    <p role="alert" className="text-white/70 max-w-sm mb-7 text-[0.9375rem] leading-relaxed">
      Tu sesión sigue abierta. Revisa la conexión a internet e intenta de nuevo.
    </p>
    <button type="button" onClick={() => window.location.reload()} className="vidrio-naranja font-semibold px-6 h-11 rounded-xl transition">
      Reintentar
    </button>
    <button type="button" onClick={onLogout} className="mt-3 px-4 h-11 text-sm text-white/70 hover:text-white transition-colors rounded-lg">
      Cerrar sesión
    </button>
  </main>
);

export default PerfilErrorScreen;
