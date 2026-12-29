import { CATEGORIAS, ESTADOS, CONDICIONES, CATEGORIAS_CON_CARGADOR } from '../config/constants';
import { formatFecha, formatFechaHora, hoyLocal, isoDeTimestamp } from './format';
import { cambiosLegibles, textoAnulado } from './historial';
import { fechaDelTrabajo } from './report';

// La librería de Excel (xlsx) pesa bastante y la mayoría de las visitas
// nunca exportan/importan nada — se carga solo cuando de verdad se usa,
// en vez de ir siempre en el paquete inicial de la app.
const loadXLSX = () => import('xlsx');

export const COLUMNS = [
  { key: 'nombre',           label: 'Nombre' },
  { key: 'categoria',        label: 'Categoría' },
  { key: 'estado',           label: 'Estado' },
  { key: 'condicion',        label: 'Condición' },
  { key: 'numeroInventario', label: 'N° Inventario' },
  { key: 'numeroSerial',     label: 'N° Serial' },
  { key: 'cargador',         label: 'Cargador' },
  { key: 'fechaIngreso',     label: 'Fecha de Ingreso' },
  { key: 'personaEncargada', label: 'Persona Encargada' },
  { key: 'observaciones',    label: 'Observaciones' },
];

// Neutraliza inyección de fórmulas al exportar: si un valor libre (nombre,
// observaciones, notas…) empieza con un carácter que Excel/Sheets puede
// interpretar como inicio de fórmula, se le antepone un apóstrofe para que
// quede como texto plano en vez de ejecutarse al abrir el archivo.
const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;
// Lo contrario, al importar un archivo que salió de aquí
const sinApostrofe = (s) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);
export const sanitizeCell = (value) => {
  const str = (value ?? '').toString();
  return FORMULA_TRIGGER_RE.test(str) ? `'${str}` : str;
};

const DIACRITICS_RE = /[̀-ͯ]/g;
export const normalize = (s) =>
  (s ?? '').toString().trim().toLowerCase().normalize('NFD').replace(DIACRITICS_RE, '')
    .replace(/°/g, '') // "N° Inventario" -> "n inventario", igual que en HEADER_MAP
    .replace(/\s+/g, ' ');

export const matchFromList = (value, list) => {
  const norm = normalize(value);
  if (!norm) return null;
  const exact = list.find(o => normalize(o) === norm);
  if (exact) return exact;
  // "No disponible" o "sin uso" dicen lo contrario de lo que contienen
  if (/^(no|sin)\b/.test(norm)) return null;
  const partial = list.find(o => normalize(o).includes(norm) || norm.includes(normalize(o)));
  return partial ?? null;
};

// "05/03/2025" escrito como texto es 5 de marzo (día/mes/año), no 3 de mayo.
const isoSiExiste = (a, m, d) => {
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().split('T')[0] : '';
};
export const excelDateToISO = (value) => {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString().split('T')[0];
  const str = (value ?? '').toString().trim();
  if (!str) return '';
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]|$)/.exec(str);
  if (iso) return isoSiExiste(+iso[1], +iso[2], +iso[3]);
  const dma = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(str);
  if (dma) {
    const [d, m, a] = [+dma[1], +dma[2], +dma[3] + (dma[3].length === 2 ? 2000 : 0)];
    return isoSiExiste(a, m, d) || isoSiExiste(a, d, m); // 03/25/2025 solo puede ser mes/día
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime()) && /\d{4}/.test(str)) return isoSiExiste(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  return '';
};

// ── Exportar ──────────────────────────────────
export async function exportInventory(items) {
  const XLSX = await loadXLSX();
  const rows = items.map(item => ({
    'Nombre': sanitizeCell(item.nombre),
    'Categoría': item.categoria ?? '',
    'Estado': item.estado ?? '',
    'Condición': item.condicion ?? 'Usado',
    'N° Inventario': sanitizeCell(item.numeroInventario),
    'N° Serial': sanitizeCell(item.numeroSerial),
    'Cargador': sanitizeCell(item.cargador),
    'Fecha de Ingreso': isoDeTimestamp(item.fechaIngreso),
    'Persona Encargada': sanitizeCell(item.personaEncargada),
    'Observaciones': sanitizeCell(item.observaciones),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [Object.fromEntries(COLUMNS.map(c => [c.label, '']))]);
  ws['!cols'] = COLUMNS.map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Inventario');

  const refRows = Array.from({ length: Math.max(CATEGORIAS.length, ESTADOS.length, CONDICIONES.length) }, (_, i) => ({
    'Categorías válidas': CATEGORIAS[i] ?? '',
    'Estados válidos': ESTADOS[i] ?? '',
    'Condiciones válidas': CONDICIONES[i] ?? '',
  }));
  const wsRef = XLSX.utils.json_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 24 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Referencia');

  XLSX.writeFile(wb, `inventario_betrmedia_${hoyLocal()}.xlsx`);
}

// ── Exportar historial de un equipo individual ─
export async function exportItemHistory(item) {
  const XLSX = await loadXLSX();
  const wb = XLSX.utils.book_new();

  const infoRows = [
    { Campo: 'Nombre',            Valor: sanitizeCell(item.nombre) },
    { Campo: 'Categoría',         Valor: item.categoria ?? '' },
    { Campo: 'Estado',            Valor: item.estado ?? '' },
    { Campo: 'Condición',         Valor: item.condicion ?? 'Usado' },
    { Campo: 'N° Inventario',     Valor: sanitizeCell(item.numeroInventario) },
    { Campo: 'N° Serial',         Valor: sanitizeCell(item.numeroSerial) },
    { Campo: 'Fecha de Ingreso',  Valor: isoDeTimestamp(item.fechaIngreso) },
    { Campo: 'Persona Encargada', Valor: sanitizeCell(item.personaEncargada) },
    { Campo: 'Observaciones',     Valor: sanitizeCell(item.observaciones) },
  ];
  const wsInfo = XLSX.utils.json_to_sheet(infoRows);
  wsInfo['!cols'] = [{ wch: 20 }, { wch: 45 }];
  XLSX.utils.book_append_sheet(wb, wsInfo, 'Datos');

  const sorted = [...(item.history ?? [])].sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());
  const historyRows = sorted.map(h => ({
    'Fecha':   h.timestamp?.toDate ? formatFechaHora(h.timestamp.toDate()) : '',
    'Usuario': sanitizeCell(h.user),
    'Acción':  sanitizeCell(h.anulado ? `${h.action}\n${textoAnulado(h, formatFecha)}` : h.action),
    'Cambios': sanitizeCell(cambiosLegibles(h.changes).map(c => `${c.campo}: '${c.de}' → '${c.a}'`).join(' | ')),
  }));
  const wsHist = XLSX.utils.json_to_sheet(historyRows.length ? historyRows : [{ Fecha: '', Usuario: '', 'Acción': 'Sin historial', Cambios: '' }]);
  wsHist['!cols'] = [{ wch: 20 }, { wch: 25 }, { wch: 45 }, { wch: 55 }];
  XLSX.utils.book_append_sheet(wb, wsHist, 'Historial');

  const safeName = (item.numeroInventario || item.nombre || 'equipo').toString().replace(/[^a-z0-9]/gi, '_');
  XLSX.writeFile(wb, `equipo_${safeName}.xlsx`);
}

// ── Reporte por periodo (movimientos de todos los equipos) ─
// `entries`: [{ fecha, timestamp, equipoNombre, equipoInv, user, action, changes }], ya filtradas y en orden (ver utils/report.js)
// `format`: 'xlsx' | 'csv' — CSV solo puede llevar una hoja, así que se
// exporta únicamente "Movimientos" (no hay una segunda hoja que perder).
export async function exportPeriodReport(entries, startDate, endDate, format = 'xlsx') {
  const XLSX = await loadXLSX();
  const rows = entries.map(e => ({
    'Fecha del trabajo': formatFecha(fechaDelTrabajo(e)?.toDate?.()),
    'Registrado el': e.timestamp?.toDate ? formatFechaHora(e.timestamp.toDate()) : '',
    'Equipo':        e.equipoNombre ? sanitizeCell(e.equipoNombre) : e.deEquipo ? '(equipo eliminado)' : '—',
    'N° Inventario': sanitizeCell(e.equipoInv ?? '—'),
    'Puesto':        sanitizeCell(e.puestoNombre ?? ''),
    'Usuario':       sanitizeCell(e.user),
    'Acción':        sanitizeCell(e.action),
    'Cambios':       sanitizeCell(cambiosLegibles(e.changes).map(c => `${c.campo}: '${c.de}' → '${c.a}'`).join(' | ')),
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Fecha del trabajo': '', 'Registrado el': '', Equipo: 'Sin movimientos en este periodo', 'N° Inventario': '', Puesto: '', Usuario: '', 'Acción': '', Cambios: '' }]);
  ws['!cols'] = [{ wch: 17 }, { wch: 20 }, { wch: 28 }, { wch: 16 }, { wch: 24 }, { wch: 25 }, { wch: 40 }, { wch: 55 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Movimientos');

  const filename = `reporte_inventario_${startDate}_a_${endDate}.${format}`;
  XLSX.writeFile(wb, filename, format === 'csv' ? { bookType: 'csv' } : undefined);
}

// ── Importar ──────────────────────────────────
const HEADER_MAP = {
  nombre: ['nombre'],
  categoria: ['categoria'],
  estado: ['estado'],
  condicion: ['condicion'],
  numeroInventario: ['n inventario', 'numero inventario', 'no inventario'],
  numeroSerial: ['n serial', 'numero serial', 'serial'],
  cargador: ['cargador'],
  fechaIngreso: ['fecha de ingreso', 'fecha ingreso', 'fecha'],
  personaEncargada: ['persona encargada', 'encargado', 'persona a cargo'],
  observaciones: ['observaciones', 'observacion'],
};

// Columnas del archivo que hacen falta. Sin Nº ni serial no se puede saber qué equipo es cada fila.
const NOMBRE_COLUMNA = Object.fromEntries(COLUMNS.map(c => [c.key, c.label]));
const OBLIGATORIAS = ['nombre', 'numeroInventario', 'fechaIngreso'];
export const revisarColumnas = (encabezados) => {
  const hay = (key) => encabezados.some(h => HEADER_MAP[key].includes(normalize(h)));
  const faltan = OBLIGATORIAS.filter(k => !hay(k)).map(k => NOMBRE_COLUMNA[k]);
  return { faltan, sirve: hay('numeroInventario') || hay('numeroSerial') };
};

function findField(row, key) {
  const headers = Object.keys(row);
  const header = headers.find(h => HEADER_MAP[key].includes(normalize(h)));
  return header ? row[header] : '';
}

export function parseRow(row, index) {
  const errors = [];
  const warnings = [];

  const texto = (key) => sinApostrofe((findField(row, key) ?? '').toString().trim());
  const nombre           = texto('nombre');
  const numeroInventario = texto('numeroInventario');
  const numeroSerial     = texto('numeroSerial');
  const cargador         = texto('cargador').toUpperCase();
  const personaEncargada = texto('personaEncargada');
  const observaciones    = texto('observaciones');

  const rawCategoria = findField(row, 'categoria');
  let categoria = matchFromList(rawCategoria, CATEGORIAS);
  const dados = categoria ? ['categoria'] : []; // columnas con un dato que sirve (ver utils/importar.js)
  if (!categoria) {
    categoria = 'Otros';
    if (rawCategoria) warnings.push(`Categoría "${rawCategoria}" no reconocida, se usó "Otros".`);
  }

  const rawEstado = findField(row, 'estado');
  let estado = matchFromList(rawEstado, [...ESTADOS, 'De Baja']);
  if (estado) dados.push('estado');
  if (!estado) {
    estado = 'Disponible';
    if (rawEstado) warnings.push(`Estado "${rawEstado}" no reconocido, se usó "Disponible".`);
  }

  const rawCondicion = findField(row, 'condicion');
  let condicion = matchFromList(rawCondicion, CONDICIONES);
  if (condicion) dados.push('condicion');
  if (!condicion) {
    // Sin dato -> se asume "Usado" (más seguro que marcar como Nuevo algo que no se sabe).
    condicion = 'Usado';
    if (rawCondicion) warnings.push(`Condición "${rawCondicion}" no reconocida, se usó "Usado".`);
  }
  if (condicion === 'Nuevo' && estado === 'En Uso') condicion = 'Usado';

  const fechaIngreso = excelDateToISO(findField(row, 'fechaIngreso'));

  if (cargador && CATEGORIAS_CON_CARGADOR.includes(categoria)) dados.push('cargador');
  Object.entries({ nombre, numeroInventario, numeroSerial, fechaIngreso, personaEncargada, observaciones }).forEach(([k, v]) => { if (v) dados.push(k); });

  if (!nombre) errors.push('Falta el nombre.');
  if (!numeroInventario) errors.push('Falta el número de inventario.');
  if (!fechaIngreso) errors.push('Falta o es inválida la fecha de ingreso.');

  return {
    _row: index + 2, _dados: dados,
    nombre, categoria, estado, condicion, numeroInventario, numeroSerial,
    ...(cargador && CATEGORIAS_CON_CARGADOR.includes(categoria) ? { cargador } : {}),
    fechaIngreso, personaEncargada, observaciones,
    errors, warnings,
  };
}

// Devuelve { filas, faltan }: `faltan` son las columnas obligatorias que el archivo no trae.
export function parseInventoryExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = async (e) => {
      let raw;
      let encabezados;
      try {
        const XLSX = await loadXLSX();
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
        encabezados = (XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })[0] ?? []).map(String).filter(h => h.trim());
      } catch {
        reject(new Error('El archivo no parece ser un Excel válido.'));
        return;
      }
      const { faltan, sirve } = revisarColumnas(encabezados);
      if (!encabezados.length) reject(new Error('La primera hoja del archivo está vacía.'));
      else if (!sirve) reject(new Error(`La primera hoja no trae las columnas del inventario. Faltan: ${faltan.join(', ')}. En la primera fila encontré: ${encabezados.slice(0, 6).join(', ')}${encabezados.length > 6 ? '…' : ''}.`));
      else if (!raw.length) reject(new Error('El archivo trae las columnas, pero ninguna fila con equipos.'));
      else resolve({ filas: raw.map(parseRow), faltan });
    };
    reader.readAsArrayBuffer(file);
  });
}
