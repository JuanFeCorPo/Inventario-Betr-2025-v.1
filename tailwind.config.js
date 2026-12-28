/** @type {import('tailwindcss').Config} */
import plugin from 'tailwindcss/plugin';

export default {
  // Los :hover solo aplican con puntero real (en celular no quedan "pegados" tras tocar)
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          orange:  '#E68E00',
          cocoa:   '#3B2200',   // texto sobre fondos naranja/ámbar (5,8:1): mismo tono que el fondo, no negro
          ember:   '#9A5700',   // naranja para TEXTO (5,6:1 sobre blanco); el naranja de marca va en fondos con texto cocoa
          amber:   '#EDAA00',
          yellow:  '#F4DB44',
          slate:   '#5E6A74',
          gray:    '#686D72',   // 5,2:1 sobre blanco (antes #8D8D8D, 3,3:1)
          ink:     '#1C2B35',
          bg:      '#F0F2F4',
          border:  '#E8EAED',
        },
      },
      // Curva ease-out fuerte (Emil Kowalski) y 150 ms como base de toda transición
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.23, 1, 0.32, 1)',
        out:     'cubic-bezier(0.23, 1, 0.32, 1)',
      },
      transitionDuration: { DEFAULT: '150ms' },
      // Sombras de tarjeta en dos capas, teñidas con la tinta de marca (profundidad suave, sin gris plano)
      boxShadow: {
        card:         '0 1px 2px rgba(28, 43, 53, 0.05), 0 4px 12px rgba(28, 43, 53, 0.05)',
        'card-hover': '0 2px 4px rgba(28, 43, 53, 0.06), 0 8px 24px rgba(28, 43, 53, 0.09)',
      },
      // Spinner más veloz: la carga se percibe más rápida
      animation: { spin: 'spin 0.7s linear infinite' },
      // Plus Jakarta Sans (texto: moderna y profesional) + IBM Plex Mono (solo códigos: Nº de inventario y serial).
      // Se sirven desde el propio sitio (@fontsource, ver main.jsx), sin depender de un CDN externo.
      fontFamily: {
        sans:    ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        body:    ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono:    ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [
    // Los controles miden 44 px y solo se encogen donde hay ratón: una tableta o un celular
    // acostado también son "anchos", así que el tamaño no puede depender de sm:.
    // bajo: pantallas de poca altura (celular acostado).
    plugin(({ addVariant }) => {
      addVariant('raton', '@media (min-width: 640px) and (pointer: fine)');
      addVariant('bajo', '@media (max-height: 500px)');
    }),
  ],
}
