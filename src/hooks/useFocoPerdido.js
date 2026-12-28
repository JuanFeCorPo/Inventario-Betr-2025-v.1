import { useEffect } from 'react';

// Con teclado: si el botón que se oprimió desaparece ("Tomar ticket", "Limpiar filtros"), el foco
// caería al principio de la página. Aquí se queda en la parte de la pantalla donde se estaba.
const ZONAS = 'form, article, section, [role="dialog"], main, #contenido';
const perdido = () => !document.activeElement || document.activeElement === document.body;

const useFocoPerdido = () => {
  useEffect(() => {
    let esperas = [];
    const onClick = (e) => {
      esperas.forEach(clearTimeout); esperas = [];
      if (e.detail !== 0) return; // clic del mouse o del dedo
      const zonas = [];
      for (let el = e.target.closest?.(ZONAS); el; el = el.parentElement?.closest(ZONAS)) zonas.push(el);
      const rescatar = () => {
        if (!perdido()) return;
        const zona = zonas.find(z => z.isConnected && z.offsetParent !== null && !z.closest('[data-state="closed"]')) ?? document.getElementById('contenido');
        if (!zona) return;
        const destino = zona.querySelector('h1, h2, h3') ?? zona;
        if (!destino.hasAttribute('tabindex')) { destino.tabIndex = -1; destino.style.outline = 'none'; }
        destino.focus({ preventScroll: true });
      };
      // La acción puede tardar en guardar: se revisa varias veces
      esperas = [150, 600, 1800].map(ms => setTimeout(rescatar, ms));
    };
    document.addEventListener('click', onClick, true);
    return () => { esperas.forEach(clearTimeout); document.removeEventListener('click', onClick, true); };
  }, []);
};

export default useFocoPerdido;
