// ─────────────────────────────────────────────
//  Navegación con direcciones (ver utils/rutas.js) y el Atrás del navegador.
//  nav: { screen, params, desde, n, k, volviendo }
//   - desde: la sección anterior dentro de la app (null si se entró directo aquí)
//   - n: cambia en cada navegación;  k: cambia cuando la sección debe empezar de cero
//   - volviendo: se llegó con Atrás/Adelante o al abrir la dirección (no mover la página)
//  Atrás con un diálogo abierto lo cierra (y él pregunta si hay algo sin guardar).
//  Si se entró directo a la pantalla, no hay paso anterior dentro de la app y Atrás se saldría:
//  `asegurarPaso` agrega uno al abrir el diálogo (state.guarda) y Atrás lo salta después.
//  Los diálogos que tienen dirección propia (la ficha de un equipo) llevan data-ruta y no cuentan.
// ─────────────────────────────────────────────

import { useCallback, useEffect, useRef, useState } from 'react';
import { aRuta, deRuta } from '../utils/rutas';
import { cerrarLoDeArriba } from './usePopover';

const h = () => window.history;
const estado = () => h().state ?? {};
const hashActual = () => window.location.hash || '#/';

// Vuelve a la altura guardada cuando el contenido ya cargó (o desiste si la persona se mueve)
const restaurarAltura = (y) => {
  const limite = Date.now() + 1500;
  let seguir = true;
  const soltar = () => { seguir = false; };
  ['wheel', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, soltar, { once: true, passive: true }));
  const paso = () => {
    if (!seguir) return;
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && Date.now() < limite) setTimeout(paso, 60);
  };
  requestAnimationFrame(paso);
};

let ponerPaso = null;
export const asegurarPaso = () => ponerPaso?.();

const useNavegacion = () => {
  const [nav, setNav] = useState(() => ({ ...deRuta(window.location.hash), desde: estado().desde ?? null, n: 1, k: 1, volviendo: true }));
  const vista = useRef(nav);
  vista.current = nav;
  const aqui = useRef({ hash: hashActual(), state: estado() });
  const reflejo = useRef(null); // cambio de filtros aún sin escribir en la dirección

  const escribir = useCallback((modo, state, hash) => {
    try { h()[modo](state, '', hash); } catch (e) { console.warn(e); return; } // Safari limita las escrituras seguidas
    aqui.current = { hash, state };
  }, []);
  const soltarReflejo = useCallback(() => {
    if (!reflejo.current) return;
    clearTimeout(reflejo.current.espera);
    const { hash } = reflejo.current;
    reflejo.current = null;
    if (hash !== hashActual()) escribir('replaceState', estado(), hash);
  }, [escribir]);

  // `quieto`: no subir la página. `reemplazar`: sin paso nuevo en el historial.
  const navegar = useCallback((screen, params = {}, { quieto = false, reemplazar = false } = {}) => {
    soltarReflejo();
    const antes = vista.current;
    const hash = aRuta(screen, params);
    let { desde } = antes;
    if (reemplazar) escribir('replaceState', estado(), hash);
    else if (hash !== hashActual()) {
      escribir('replaceState', { ...estado(), y: window.scrollY }, hashActual());
      desde = antes.screen;
      escribir('pushState', { desde }, hash);
    }
    const conId = params.ticketId || params.puestoId || params.equipoId;
    const mismaVista = screen === antes.screen && (conId || quieto);
    setNav({ screen, params, desde, n: antes.n + 1, k: antes.k + (mismaVista ? 0 : 1), volviendo: false });
    if (!quieto) window.scrollTo(0, 0);
  }, [escribir, soltarReflejo]);

  // Lo que se está viendo (filtros, búsqueda) queda en la dirección, sin paso nuevo en el historial
  const reflejar = useCallback((params) => {
    const hash = aRuta(vista.current.screen, params);
    clearTimeout(reflejo.current?.espera);
    reflejo.current = { hash, espera: setTimeout(soltarReflejo, 300) };
  }, [soltarReflejo]);

  // Volver a donde se estaba; si se entró directo por la dirección, a la portada de la sección
  const atras = useCallback((params = {}) => {
    soltarReflejo();
    if (estado().desde) h().back();
    else navegar(vista.current.screen, params, { reemplazar: true, quieto: true });
  }, [navegar, soltarReflejo]);

  useEffect(() => {
    const previa = h().scrollRestoration;
    h().scrollRestoration = 'manual';
    ponerPaso = () => {
      const e = estado();
      if (e.desde || e.guarda) return;
      const guarda = Date.now();
      escribir('replaceState', { ...e, base: guarda }, hashActual());
      escribir('pushState', { ...e, base: undefined, guarda }, hashActual());
    };
    const onPop = () => {
      const abiertos = [...document.querySelectorAll('.modal-overlay[data-state="open"]:not([data-ruta])')];
      if (abiertos.length) {
        const { hash, state } = aqui.current;
        escribir('pushState', state, hash);
        cerrarLoDeArriba();
        return;
      }
      // Era el paso agregado: Atrás sigue de largo hasta donde la persona quería volver
      const antes = aqui.current;
      const sobraba = !!estado().base && antes.state?.guarda === estado().base;
      clearTimeout(reflejo.current?.espera);
      reflejo.current = null;
      aqui.current = { hash: hashActual(), state: estado() };
      if (sobraba) h().back();
      if (sobraba && antes.hash === hashActual()) return;
      const destino = deRuta(window.location.hash);
      setNav(p => ({ ...destino, desde: estado().desde ?? null, n: p.n + 1, k: destino.screen === p.screen ? p.k : p.k + 1, volviendo: true }));
      restaurarAltura(estado().y ?? 0);
    };
    window.addEventListener('popstate', onPop);
    return () => { ponerPaso = null; h().scrollRestoration = previa; window.removeEventListener('popstate', onPop); clearTimeout(reflejo.current?.espera); };
  }, [escribir]);

  return { nav, navegar, reflejar, atras };
};

export default useNavegacion;
