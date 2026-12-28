// Crea la plantilla en blanco del cronograma (F-MAN-01) a partir de uno real: quedan el
// logo, el encabezado, los anchos y el estilo de una fila; se borran equipos y observaciones.
// Uso: node scripts/hojas-de-vida/crear-plantilla-cronograma.mjs "<F-MAN-01.xlsx>"
import ExcelJS from 'exceljs';

const [, , origen] = process.argv;
if (!origen) { console.error('Falta la ruta del F-MAN-01.xlsx'); process.exit(1); }
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(origen);
wb.worksheets.slice(1).forEach(ws => wb.removeWorksheet(ws.id));
const ws = wb.worksheets[0];
ws.name = 'Cronograma';
ws.conditionalFormattings = [];
for (const m of Object.values(ws._merges)) { const { top, left, bottom, right } = m.model; if (top >= 6) ws.unMergeCells(top, left, bottom, right); }
ws.getCell('A4').value = null;
ws.getCell('E1').value = 'CRONOGRAMA DE MANTENIMIENTO DE EQUIPOS E INFRAESTRUCTURA'; // el original dice "infraestrcutura"
ws.getCell('C5').value = 'Nombre del equipo o infraestructura';
for (let r = 6; r <= ws.rowCount; r++) {
  for (let c = 1; c <= 17; c++) { const cell = ws.getCell(r, c); cell.value = null; if (r > 7) cell.style = {}; }
}
ws.spliceRows(8, ws.rowCount);
// La fila de muestra queda sin el color de "MC" y "E"
for (const r of [6, 7]) for (let c = 6; c <= 16; c++) ws.getCell(r, c).style = JSON.parse(JSON.stringify(ws.getCell(r, 5).style));
// Google Sheets exporta el logo diminuto en la esquina: se deja centrado en A1:D2, como en la hoja
const [logo] = ws.getImages();
if (logo) {
  Object.assign(logo.range.tl, { nativeCol: 1, nativeColOff: 125 * 9525, nativeRow: 0, nativeRowOff: 2 * 9525 });
  logo.range.ext = { width: 96, height: 48 };
}
wb.media = wb.media.slice(0, 1);
wb.creator = 'Betrmedia'; wb.lastModifiedBy = 'Betrmedia';
await wb.xlsx.writeFile('public/plantillas/F-MAN-01.xlsx');
console.log('public/plantillas/F-MAN-01.xlsx');
