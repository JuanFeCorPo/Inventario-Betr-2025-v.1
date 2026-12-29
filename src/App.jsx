import { lazy, Suspense, useState, useEffect } from 'react';
import {
  onAuthStateChanged, signInWithEmailAndPassword,
  signOut, sendPasswordResetEmail,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, arrayUnion, serverTimestamp, Timestamp } from 'firebase/firestore';

import { firebaseConfig, configError, initFirebase } from './config/firebase';
import { esErrorDeCredenciales, isLoginLocked, recordFailedLogin, clearLoginAttempts } from './utils/loginLockout';
import { COMPANY_DOMAIN, accessForUnregistered, isCompanyEmail, isGoogleUser } from './utils/roles';
import LoginScreen        from './screens/LoginScreen';
import ColaboradorScreen  from './screens/ColaboradorScreen';
import { Avisos, Spinner } from './components/ui';
import useFocoPerdido from './hooks/useFocoPerdido';
import { escuchar } from './hooks/useConexion';
import { renombrarEnTickets } from './hooks/useTickets';
import { olvidarBorradores } from './hooks/useSinGuardar';
import ConfigErrorScreen  from './screens/ConfigErrorScreen';
import PerfilErrorScreen  from './screens/PerfilErrorScreen';

// Las pantallas de T.I. van aparte: el colaborador no las descarga. Si el archivo ya no existe
// (se publicó una versión nueva con la página abierta), se recarga una sola vez.
const CLAVE_RECARGA = 'betr-recarga-version';
const StaffApp = lazy(() => import('./screens/StaffApp').catch((e) => {
  console.error('No se pudo cargar la aplicación:', e);
  try {
    if (Date.now() - Number(sessionStorage.getItem(CLAVE_RECARGA) || 0) > 60000) {
      sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()));
      window.location.reload();
      return new Promise(() => {});
    }
  } catch { /* sin almacenamiento: se muestra la pantalla para reintentar */ }
  return { default: PerfilErrorScreen };
}));

const Cargador = () => (
  <div className="min-h-screen bg-brand-bg flex justify-center items-center">
    <Spinner size="lg" />
  </div>
);

// ── Entrada directa desde BETR People Center ──────────────────────────────────
// El menú de BETR PC abre /?entrar=google&correo=persona@betrmedia.com. Si aquí no hay
// sesión, se va directo a Google con esa cuenta ya escogida: como la persona acaba de
// entrar a BETR PC con ella, Google la devuelve sin pedir nada. Las reglas de acceso
// (accessForUnregistered y firestore.rules) no cambian: sigue siendo un ingreso con Google.
// Los parámetros se quitan de la dirección y un intento fallido no se repite en 2 minutos.
const CLAVE_ENTRADA = 'betr-entrada-directa';
function leerEntradaDirecta() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('entrar') !== 'google') return null;
    const correo = (url.searchParams.get('correo') || '').trim().toLowerCase();
    url.searchParams.delete('entrar');
    url.searchParams.delete('correo');
    window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
    return isCompanyEmail(correo) ? correo : null;
  } catch { return null; }
}
const ENTRADA_DIRECTA = typeof window !== 'undefined' ? leerEntradaDirecta() : null;
const intentoReciente = () => {
  try { return Date.now() - Number(sessionStorage.getItem(CLAVE_ENTRADA) || 0) < 120000; } catch { return true; }
};
const marcarIntento = () => { try { sessionStorage.setItem(CLAVE_ENTRADA, String(Date.now())); } catch { /* sin almacenamiento */ } };

function proveedorGoogle(correo) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters(correo
    ? { hd: COMPANY_DOMAIN, login_hint: correo }
    : { hd: COMPANY_DOMAIN, prompt: 'select_account' });
  return provider;
}

export default function App() {
  useFocoPerdido();
  const [user,     setUser]     = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [auth,     setAuth]     = useState(null);
  const [db,       setDb]       = useState(null);
  const [hasError, setHasError] = useState(!!configError);
  const [authError, setAuthError] = useState(null); // { tipo, mensaje } o null
  const [authNotice, setAuthNotice] = useState('');
  const [perfilError, setPerfilError] = useState(false); // hay sesión, pero no se pudo leer el perfil

  useEffect(() => {
    if (!firebaseConfig) { setHasError(true); setLoading(false); return; }
    try {
      const { auth: a, db: d } = initFirebase();
      setAuth(a);
      setDb(d);
    } catch (e) {
      console.error('Error inicializando Firebase:', e);
      setHasError(true);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Mientras Firebase no diga si hay sesión, sigue el cargador: mostrar el login aquí hacía
    // que quien ya había entrado lo viera un instante al recargar o al volver de Google.
    if (!auth) return;

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setPerfilError(false);
      if (fbUser) {
        const userRef = doc(db, 'users', fbUser.uid);
        let   snap;
        try {
          snap = await getDoc(userRef);
        } catch (e) {
          // Sin red o Firestore no responde: la sesión sigue viva, no se manda al login.
          console.error('No se pudo leer el perfil:', e);
          setPerfilError(true);
          setLoading(false);
          return;
        }

        // Primera vez con la cuenta de Google de la empresa: se registra sola
        // como Colaborador (firestore.rules solo permite exactamente esto).
        if (!snap.exists() && accessForUnregistered(fbUser) === 'signup') {
          const email = fbUser.email.toLowerCase();
          try {
            await setDoc(userRef, {
              email,
              nombre: (fbUser.displayName || '').slice(0, 120),
              role: 'Colaborador',
              active: true,
              createdAt: serverTimestamp(),
              history: [{ timestamp: Timestamp.now(), user: email, action: 'Se registró con Google.' }],
            });
            snap = await getDoc(userRef);
          } catch (e) {
            console.error('No se pudo registrar al colaborador:', e);
          }
        }

        if (!snap.exists()) {
          // No está registrado en el sistema → denegar acceso
          await signOut(auth);
          setAuthError(isGoogleUser(fbUser) && !isCompanyEmail(fbUser.email)
            ? { tipo: 'dominio', mensaje: `${fbUser.email} no es una cuenta de Betrmedia. Entra con tu correo @${COMPANY_DOMAIN}.` }
            : { tipo: 'sin-acceso', mensaje: 'Tu cuenta todavía no tiene acceso a esta herramienta.' });
          setUser(null);
        } else {
          const data = snap.data();
          if (!(data.active ?? true)) {
            // Cuenta desactivada → denegar acceso
            await signOut(auth);
            setAuthError({ tipo: 'desactivada', mensaje: 'Tu acceso a esta herramienta está desactivado.' });
            setUser(null);
          } else {
            setAuthError(null);
            setUser({ ...fbUser, role: data.role ?? 'Lector', nombre: data.nombre || fbUser.displayName || '' });
          }
        }
      } else {
        // Viene de BETR PC y no hay sesión: directo a Google con su cuenta (sin pantalla de login).
        if (ENTRADA_DIRECTA && !intentoReciente()) {
          marcarIntento();
          try {
            await signInWithRedirect(auth, proveedorGoogle(ENTRADA_DIRECTA));
            return; // la página se va a Google; el cargador sigue visible
          } catch (e) {
            console.error('No se pudo iniciar la entrada directa:', e);
          }
        }
        setUser(null);
      }
      setLoading(false);
    });

    return unsub;
  }, [auth, db]);

  // El rol y el acceso valen en el momento en que alguien los cambia, sin recargar
  const uid = user?.uid;
  useEffect(() => {
    if (!db || !auth || !uid) return undefined;
    return escuchar(doc(db, 'users', uid), (snap) => {
      const data = snap.data();
      if (!data || !(data.active ?? true)) {
        olvidarBorradores();
        setAuthError(data ? { tipo: 'desactivada', mensaje: 'Tu acceso a esta herramienta está desactivado.' }
          : { tipo: 'sin-acceso', mensaje: 'Tu cuenta todavía no tiene acceso a esta herramienta.' });
        signOut(auth);
        return;
      }
      const role = data.role ?? 'Lector';
      setUser(prev => (!prev || (prev.role === role && (!data.nombre || prev.nombre === data.nombre)) ? prev : { ...prev, role, nombre: data.nombre || prev.nombre }));
    });
  }, [db, auth, uid]);

  const handleLogin = async (email, password) => {
    if (!auth) throw new Error('Firebase auth no está listo.');
    setAuthError(null);
    setAuthNotice('');

    // El bloqueo se revisa en Firestore (no solo en este navegador) antes
    // de intentar el login, para que no se pueda evadir borrando el caché.
    if (await isLoginLocked(db, email)) {
      const err = new Error('Cuenta bloqueada temporalmente por demasiados intentos fallidos.');
      err.code = 'login/locked';
      throw err;
    }

    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      await clearLoginAttempts(db, email);
      return result;
    } catch (err) {
      if (esErrorDeCredenciales(err?.code)) await recordFailedLogin(db, email).catch(e => console.error('No se registró el intento:', e));
      throw err;
    }
  };

  // Google Workspace: lo usan los colaboradores (y quien quiera del equipo de T.I.).
  // `hd` solo sugiere el dominio en el selector de cuentas; el control real
  // está en accessForUnregistered (arriba) y en firestore.rules.
  //
  // La ventana emergente falla en la app instalada (PWA) y en los navegadores
  // internos de otras apps (enlace abierto desde Slack, Instagram…): ahí, o si el
  // navegador la bloquea, se entra redirigiendo la página a Google y de vuelta.
  const handleGoogleLogin = async () => {
    if (!auth) throw new Error('Firebase auth no está listo.');
    setAuthError(null);
    setAuthNotice('');
    // Si vino de BETR PC, el botón también sugiere esa cuenta
    const provider = proveedorGoogle(ENTRADA_DIRECTA);
    const sinVentanas = window.matchMedia?.('(display-mode: standalone)').matches
      || /FBAN|FBAV|Instagram|Line\/|Slack|; wv\)/i.test(navigator.userAgent);
    if (sinVentanas) return signInWithRedirect(auth, provider);
    try {
      return await signInWithPopup(auth, provider);
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') return signInWithRedirect(auth, provider);
      throw err;
    }
  };

  // Al volver de la redirección a Google, un error se mostraría en ningún lado: se lleva al login.
  useEffect(() => {
    if (!auth) return;
    getRedirectResult(auth).catch((err) => {
      console.error('Error al volver de Google:', err);
      setAuthError({ tipo: 'google', mensaje: 'No se pudo terminar el ingreso con Google. Intenta de nuevo.' });
    });
  }, [auth]);

  // Envía el enlace para crear una contraseña nueva (lo gestiona Firebase Auth).
  const handleResetPassword = (email) => sendPasswordResetEmail(auth, email);

  const handleLogout = () => { olvidarBorradores(); return signOut(auth); };

  // El Administrador puede ponerse su nombre (las cuentas de correo y contraseña no lo traen)
  const handleGuardarNombre = async (nombre) => {
    await updateDoc(doc(db, 'users', user.uid), {
      nombre,
      history: arrayUnion({ timestamp: Timestamp.now(), user: user.email, action: `Cambió su nombre a "${nombre}".` }),
    });
    // Sus tickets muestran el nombre nuevo; si falla, siguen siendo suyos por la cuenta
    await renombrarEnTickets(db, user, nombre).catch(e => console.error('No se actualizó el nombre en los tickets:', e));
    setUser(prev => ({ ...prev, nombre }));
  };

  // La sesión no se cierra sola: ni al recargar la página ni por inactividad (T.I. necesita la app
  // abierta todo el día para ver los tickets). Se cierra solo con "Cerrar sesión".

  if (loading) return <Cargador />;

  if (hasError) return <ConfigErrorScreen />;
  if (perfilError) return <PerfilErrorScreen onLogout={handleLogout} />;
  if (!user)    return <LoginScreen onLogin={handleLogin} onGoogleLogin={handleGoogleLogin} onResetPassword={handleResetPassword} accessError={authError} notice={authNotice} />;

  // El colaborador solo ve su pantalla: nunca el inventario ni las demás.
  // El personal de T.I. entra al marco con pestañas (StaffApp); la navegación vive allí.
  const screenEl = user.role === 'Colaborador'
    ? <ColaboradorScreen db={db} user={user} onLogout={handleLogout} />
    : <Suspense fallback={<Cargador />}><StaffApp db={db} user={user} onLogout={handleLogout} onGuardarNombre={handleGuardarNombre} /></Suspense>;

  return (
    <>
      {screenEl}
      <Avisos />
    </>
  );
}
