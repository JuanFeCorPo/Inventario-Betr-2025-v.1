// ─────────────────────────────────────────────
//  Cronograma F-MAN-01 como documento: Excel sobre la plantilla real
//  (public/plantillas/F-MAN-01.xlsx) y PDF con la misma cuadrícula.
//  Los datos son siempre los de la plataforma en el momento de descargar.
// ─────────────────────────────────────────────

import { cargarPlantilla, bajarExcel, abrirImpresion } from './hojaDeVidaExport';
import { esc } from './hojaDeVida';
import { MESES } from './cronograma';

const AZUL = '1155CC', VERDE = '00FF00', ROSA = 'F4CCCC', CREMA = 'FFF2CC';
const NOTAS = [
  'NOTA 1: El cronograma de mantenimiento de cómputo programado para el mes de junio contempla la atención de 3 a 4 equipos diarios. Bajo un esquema de 5 días a la semana, se estima cubrir el 100% de los ordenadores en un lapso de 30 días.',
  'NOTA 2: Para garantizar que el mantenimiento se realice de forma correcta y eficiente, es indispensable que el equipo esté disponible por un máximo de dos horas y media sin intervención del usuario.',
];
const COL_MES = 5; // E = enero
const COL_OBS = 17; // Q
const nombreDoc = (anio) => `F-MAN-01-V02 Cronograma de mant de equipo e infraestructura ${anio}`;
const fueraDeUso = (f) => f.rango >= 4;

export async function descargarCronogramaExcel(filas, anio) {
  const wb = await cargarPlantilla('F-MAN-01');
  const ws = wb.worksheets[0];
  ws.name = `Computadores ${anio}`;
  ws.getCell('A4').value = `AÑO: ${anio}`;
  const clon = (v) => JSON.parse(JSON.stringify(v ?? {}));
  const estilos = [6, 7].map(r => Array.from({ length: COL_OBS }, (_, c) => clon(ws.getCell(r, c + 1).style)));
  const fondo = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${argb}` } });
  const letra = (extra = {}) => ({ name: 'Arial', size: 10, ...extra });
  const blanca = letra({ color: { argb: 'FFFFFFFF' } });

  filas.forEach((f, i) => {
    const p = 6 + i * 2;
    [p, p + 1].forEach((r, k) => { for (let c = 1; c <= COL_OBS; c++) ws.getCell(r, c).style = clon(estilos[k][c - 1]); });
    [1, 2, 3, COL_OBS].forEach(c => ws.mergeCells(p, c, p + 1, c));
    ws.getCell(p, 1).value = f.n;
    ws.getCell(p, 2).value = f.codigo;
    ws.getCell(p, 3).value = f.nombre;
    ws.getCell(p, 4).value = 'P';
    ws.getCell(p + 1, 4).value = 'E';
    if (fueraDeUso(f)) [2, 3].forEach(c => { ws.getCell(p, c).fill = fondo(ROSA); });
    f.plan.forEach(m => { const c = ws.getCell(p, COL_MES + m - 1); c.value = 'MC'; c.fill = fondo(AZUL); c.font = blanca; });
    f.hechos.forEach((_, m) => { const c = ws.getCell(p + 1, COL_MES + m - 1); c.value = 'E'; c.fill = fondo(VERDE); });
    if (f.observaciones.length) {
      ws.getCell(p, COL_OBS).value = {
        richText: f.observaciones.flatMap(({ mes, texto }, j) => [
          { text: `${j ? '\n' : ''}${MESES[mes - 1]}: `, font: letra({ bold: true }) }, { text: texto, font: letra() },
        ]),
      };
    }
    // Las celdas combinadas no crecen solas: alto según el texto más largo
    const lineas = Math.max(2, Math.ceil(f.nombre.length / 26),
      f.observaciones.reduce((n, o) => n + Math.ceil((o.texto.length + 12) / 100), 0));
    [p, p + 1].forEach(r => { ws.getRow(r).height = (lineas * 12.75) / 2; });
  });

  const fin = 6 + filas.length * 2 + 1;
  const leyenda = (r, texto, color, font) => Object.assign(ws.getCell(r, 2), { value: texto, fill: fondo(color), font, alignment: { vertical: 'middle' } });
  leyenda(fin, 'E: Ejecutado', VERDE, letra());
  leyenda(fin + 1, 'MC: Mantenimiento de Computo', AZUL, blanca);
  const borde = { style: 'medium' };
  NOTAS.forEach((texto, i) => {
    const r = fin + i * 2;
    Object.assign(ws.getCell(r, COL_OBS), {
      value: texto, fill: fondo(CREMA), font: letra({ bold: true }),
      alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
      border: { top: borde, bottom: borde, left: borde, right: borde },
    });
    ws.getRow(r).height = 39;
  });

  Object.assign(ws.pageSetup, { orientation: 'landscape', paperSize: 9, scale: undefined, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:5' });
  await bajarExcel(wb, nombreDoc(anio));
}

export function htmlCronograma(filas, anio, { logoUrl = '' } = {}) {
  const mes = (activo, clase, texto) => (activo ? `<td class="${clase}">${texto}</td>` : '<td></td>');
  const cuerpo = filas.map(f => `<tbody><tr>
    <td rowspan="2">${f.n}</td><td rowspan="2"${fueraDeUso(f) ? ' class="fuera"' : ''}>${esc(f.codigo)}</td><td rowspan="2"${fueraDeUso(f) ? ' class="fuera"' : ''}>${esc(f.nombre)}</td><td>P</td>
    ${MESES.map((_, i) => mes(f.plan.includes(i + 1), 'mc', 'MC')).join('')}
    <td rowspan="2" class="obs">${f.observaciones.map(o => `<b>${MESES[o.mes - 1]}:</b> ${esc(o.texto)}`).join('<br>')}</td></tr>
    <tr><td>E</td>${MESES.map((_, i) => mes(f.hechos.has(i + 1), 'ej', 'E')).join('')}</tr></tbody>`).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${esc(nombreDoc(anio))}</title><style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Arial, sans-serif; font-size: 7.5px; color: #000; margin: 0; }
  table { border-collapse: collapse; width: 100%; table-layout: fixed; }
  td, th { border: 1px solid #000; padding: 1px 2px; height: 11px; text-align: center; vertical-align: middle; font-weight: 400; overflow-wrap: break-word; }
  thead { display: table-header-group; } tbody { break-inside: avoid; }
  .mes { font-size: 6px; padding: 1px 0; } .mc { background: #${AZUL}; color: #fff; } .ej { background: #${VERDE}; } .fuera { background: #${ROSA}; }
  .logo img { height: 30px; display: block; margin: 0 auto; } .b { font-weight: 700; font-size: 9px; }
  .pie { display: flex; gap: 12px; margin-top: 10px; break-inside: avoid; align-items: flex-start; }
  .ley span { display: block; padding: 3px 8px; white-space: nowrap; } .nota { border: 2px solid #000; background: #${CREMA}; padding: 4px 6px; font-weight: 700; flex: 1; text-align: center; }
  </style></head><body><table>
  <colgroup><col style="width:2.4%"><col style="width:7.5%"><col style="width:13%"><col style="width:1.6%">${'<col style="width:3.7%">'.repeat(12)}<col></colgroup>
  <thead><tr><th colspan="4" rowspan="2" class="logo">${logoUrl ? `<img src="${esc(logoUrl)}" alt="Betrmedia">` : 'betrmedia'}</th><th colspan="11" rowspan="2" class="b">CRONOGRAMA DE MANTENIMIENTO DE EQUIPOS E INFRAESTRUCTURA</th><th colspan="2" class="b">Código: F-MAN-01</th></tr>
  <tr><th colspan="2" class="b">Versión: 02</th></tr><tr><th colspan="17" class="b">AÑO: ${anio}</th></tr>
  <tr><th>Item</th><th>Código</th><th>Nombre del equipo o infraestructura</th><th></th>${MESES.map(m => `<th class="mes">${m}</th>`).join('')}<th>Observaciones</th></tr></thead>
  ${cuerpo}</table>
  <div class="pie"><div class="ley"><span class="ej">E: Ejecutado</span><span class="mc">MC: Mantenimiento de Cómputo</span></div>${NOTAS.map(n => `<div class="nota">${esc(n)}</div>`).join('')}</div>
  </body></html>`;
}
// Devuelve false si el navegador bloqueó la ventana.
export const imprimirCronograma = (filas, anio) => abrirImpresion((logoUrl) => htmlCronograma(filas, anio, { logoUrl }));
