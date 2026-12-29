import { useState, useRef, useEffect } from 'react';

// ── Presencia, Escape y menús desplegables ───
// Mantiene montado un elemento unos ms después de cerrarlo para que alcance
// a animar la salida (la salida es más corta que la entrada).
export const usePresence = (open, ms = 150) => {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) { setMounted(true); return undefined; }
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return open || mounted;
};

// Escape cierra solo lo que está más arriba (un modal sobre otro, un menú dentro de un modal).
const escapeStack = [];
// Para el Atrás del navegador (useNavegacion): cierra lo mismo que cerraría Escape
export const cerrarLoDeArriba = () => escapeStack.at(-1)?.cb.current?.();
export const useEscape = (active, onClose) => {
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    const entry = { cb };
    escapeStack.push(entry);
    const handler = (e) => {
      if (e.key === 'Escape' && escapeStack[escapeStack.length - 1] === entry) cb.current?.();
    };
    document.addEventListener('keydown', handler);
    return () => {
      escapeStack.splice(escapeStack.indexOf(entry), 1);
      document.removeEventListener('keydown', handler);
    };
  }, [active]);
};

// Bloquea el scroll de la página mientras haya algún modal abierto (cuenta modales apilados).
let scrollLocks = 0;
export const useScrollLock = (active) => {
  useEffect(() => {
    if (!active) return undefined;
    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden';
    return () => {
      if (--scrollLocks === 0) document.body.style.overflow = '';
    };
  }, [active]);
};

// Menú desplegable: abrir/cerrar, clic fuera, Escape y salida animada.
// Grupos de opciones (role="radiogroup"): las flechas eligen la siguiente, como en un radio nativo.
// Va en el onKeyDown del grupo; cada opción lleva tabIndex={tabRadio(elegida, hayElegida, i)}.
export const teclasRadio = (e) => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!d) return;
  const opciones = [...e.currentTarget.querySelectorAll('[role="radio"]')];
  const i = opciones.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const otra = opciones[(i + d + opciones.length) % opciones.length];
  otra.focus();
  otra.click();
};
export const tabRadio = (elegida, hayElegida = true, i = 0) => (elegida || (!hayElegida && i === 0) ? 0 : -1);

// ── A dónde vuelve el foco al cerrar un modal ──
// Normalmente, a quien lo abrió. Si fue una opción de un menú, al botón del menú; si fue un
// botón de otro modal que ya se cerró, a quien abrió aquel.
const origenes = new WeakMap(); // panel del modal → candidatos
export const candidatosDeFoco = (el) => {
  if (!(el instanceof HTMLElement) || el === document.body) return [];
  const menu = el.closest('[data-popover]')?.querySelector('button');
  return [menu ?? el, ...(origenes.get(el.closest('.modal-panel')) ?? [])];
};
export const recordarOrigen = (panel, candidatos) => { if (panel) origenes.set(panel, candidatos); };
export const devolverFoco = (candidatos) => {
  // Si al cerrarse se abrió otro diálogo, el foco ya es de su campo: no se le quita
  if (document.activeElement?.closest('.modal-overlay[data-state="open"]')) return;
  // Si ya no queda ninguno (se eliminó la fila), al contenido: no al principio de la página
  (candidatos.find(c => c.isConnected && !c.disabled && !c.closest('[data-state="closed"]')) ?? document.getElementById('contenido'))?.focus({ preventScroll: true });
};

export const usePopover = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handler = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    // Tab fuera del menú también lo cierra
    const salir = (e) => { if (e.relatedTarget && ref.current && !ref.current.contains(e.relatedTarget)) setOpen(false); };
    const caja = ref.current;
    document.addEventListener('mousedown', handler);
    caja?.addEventListener('focusout', salir);
    return () => { document.removeEventListener('mousedown', handler); caja?.removeEventListener('focusout', salir); };
  }, [open]);
  // Menús (role="menu"): flechas, Inicio y Fin recorren las opciones
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const menu = ref.current?.querySelector('[role="menu"]');
      if (!menu || !ref.current.contains(document.activeElement) || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const opciones = [...menu.querySelectorAll('[role^="menuitem"]:not([disabled])')].filter(o => o.offsetParent);
      const i = opciones.indexOf(document.activeElement);
      const n = opciones.length;
      const j = { ArrowDown: (i + 1) % n, ArrowUp: i < 0 ? n - 1 : (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
      if (j === undefined || !n) return;
      e.preventDefault();
      opciones[j].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => { if (ref.current) ref.current.dataset.popover = ''; });
  useEscape(open, () => {
    if (ref.current?.contains(document.activeElement)) ref.current.querySelector('button')?.focus();
    setOpen(false);
  });
  const shown = usePresence(open, 120);
  return { open, setOpen, ref, shown };
};
