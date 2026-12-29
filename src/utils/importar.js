// ─────────────────────────────────────────────
//  Importar inventario desde Excel: qué hacer con cada fila. Lógica pura.
//  Un equipo se reconoce por su Nº de inventario y, si no, por su serial. Lo que ya existe
//  nunca se crea otra vez: se deja igual o, si la persona lo pide, se actualiza.
// ─────────────────────────────────────────────

import { isoDeTimestamp } from './format';
import { cambiosLegibles } from './historial';

const clave = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
// "N/A", "Sin número" o "-" no identifican a nadie
const identifica = (s, minimo = 1) => /\d/.test(s) && s.length >= minimo;
const MIN = { numeroInventario: 1, numeroSerial: 3 };

const CAMPOS = ['nombre', 'categoria', 'estado', 'condicion', 'numeroInventario', 'numeroSerial', 'cargador', 'fechaIngreso', 'personaEncargada', 'observaciones'];
const actual = (item, k) => (k === 'fechaIngreso' ? isoDeTimestamp(item.fechaIngreso) : k === 'condicion' ? item.condicion ?? 'Usado' : String(item[k] ?? '').trim());

// Lo que el Excel cambiaría en un equipo que ya existe: solo celdas escritas (una vacía no borra nada).
// Las bajas y el puesto se manejan en la app, donde quedan con motivo y en la hoja de vida.
export const cambiosDeFila = (fila, item) => {
  const cambios = [];
  const notas = [];
  for (const k of CAMPOS) {
    if (!fila._dados.includes(k)) continue;
    const de = actual(item, k);
    const a = fila[k] ?? '';
    if (de === a) continue;
    if (k === 'estado' && (a === 'De Baja' || de === 'De Baja')) { notas.push('La baja se hace desde su ficha: el estado no cambia.'); continue; }
    if (k === 'estado' && a === 'Disponible' && item.puestoId) { notas.push('Está en un puesto: el estado no cambia.'); continue; }
    if (k === 'personaEncargada' && item.puestoId) { notas.push('Está en un puesto: el encargado no cambia.'); continue; }
    cambios.push({ field: k, from: de, to: a });
  }
  return { cambios, notas };
};

// Clasifica las filas contra el inventario. `tipo`:
//  nuevo · cambia (existe y trae algo distinto) · igual (existe, nada que hacer) · error (no se puede importar)
export const clasificarFilas = (filas, items) => {
  const indice = (campo) => {
    const m = new Map();
    items.forEach(i => { const k = clave(i[campo]); if (identifica(k, MIN[campo])) m.set(k, [...(m.get(k) ?? []), i]); });
    return m;
  };
  const porNumero = indice('numeroInventario');
  const porSerial = indice('numeroSerial');
  const vistos = new Set();
  const seriales = new Set();
  const tocados = new Set();

  return filas.map(fila => {
    const num = clave(fila.numeroInventario);
    const ser = clave(fila.numeroSerial);
    const base = { ...fila, warnings: [...fila.warnings], errors: [...fila.errors], cambios: [], existente: null };
    const error = (msg) => ({ ...base, tipo: 'error', errors: [msg] });

    if (identifica(num) && vistos.has(num)) return error('Nº de inventario repetido en este archivo.');
    vistos.add(num);
    if (identifica(ser, 3) && seriales.has(ser)) return error('Serial repetido en este archivo.');
    seriales.add(ser);

    const conNumero = identifica(num) ? porNumero.get(num) ?? [] : [];
    const conSerial = identifica(ser, 3) ? porSerial.get(ser) ?? [] : [];
    if (conNumero.length > 1) return error(`Hay ${conNumero.length} equipos con este Nº en el inventario: corrígelos primero.`);
    if (!conNumero.length && conSerial.length > 1) return error(`Hay ${conSerial.length} equipos con este serial en el inventario: corrígelos primero.`);

    const existente = conNumero[0] ?? conSerial[0] ?? null;
    if (!existente) {
      if (fila.errors.length) return { ...base, tipo: 'error' };
      if (fila.estado === 'De Baja') return error('Está De Baja y no existe en el inventario: no se crea.');
      return { ...base, tipo: 'nuevo' };
    }
    const otro = conSerial.find(i => i.id !== existente.id);
    if (otro) return error(`El serial es de otro equipo: ${otro.nombre} (${otro.numeroInventario || 'sin Nº'}).`);
    if (tocados.has(existente.id)) return error('Otra fila de este archivo es el mismo equipo.');
    tocados.add(existente.id);

    const { cambios, notas } = cambiosDeFila(fila, existente);
    // Los obligatorios que faltan son para crear: aquí el equipo ya los tiene
    return { ...base, errors: [], warnings: [...base.warnings, ...notas], existente, cambios, legibles: cambiosLegibles(cambios), tipo: cambios.length ? 'cambia' : 'igual' };
  });
};
