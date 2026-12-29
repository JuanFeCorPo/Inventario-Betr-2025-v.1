import { describe, it, expect } from 'vitest';
import { clasificarFilas } from './importar';
import { excelDateToISO, parseRow } from './excel';

const fecha = { toDate: () => new Date(2025, 2, 5, 12) };
const equipo = (extra = {}) => ({ id: 'e1', nombre: 'Portátil Dell', categoria: 'Laptops', estado: 'Disponible', condicion: 'Usado', numeroInventario: 'BM-INV-0001', numeroSerial: 'ABC123', fechaIngreso: fecha, personaEncargada: 'Betrmedia', observaciones: '', ...extra });
const fila = (datos = {}, i = 0) => parseRow({
  Nombre: 'Portátil Dell', 'Categoría': 'Laptops', Estado: 'Disponible', 'Condición': 'Usado', 'N° Inventario': 'BM-INV-0001', 'N° Serial': 'ABC123',
  'Fecha Ingreso': '2025-03-05', 'Persona Encargada': 'Betrmedia', ...datos,
}, i);
const nueva = (n, serial) => fila({ 'N° Inventario': n, 'N° Serial': serial }, +n.slice(-1));

describe('clasificarFilas', () => {
  it('reconoce lo que ya existe por su Nº, sin mirar mayúsculas ni espacios, y no lo repite', () => {
    const [r] = clasificarFilas([fila({ 'N° Inventario': ' bm-inv-0001 ' , Nombre: 'Portátil Dell' })], [equipo({ numeroInventario: 'bm-inv-0001' })]);
    expect(r.tipo).toBe('igual');
    expect(r.existente.id).toBe('e1');
  });
  it('sin el Nº, lo reconoce por el serial', () => {
    const [r] = clasificarFilas([fila({ 'N° Inventario': '' })], [equipo()]);
    expect(r).toMatchObject({ tipo: 'igual', errors: [] });
  });
  it('dice qué cambia; una celda vacía no borra nada', () => {
    const [r] = clasificarFilas([fila({ Nombre: 'Portátil Dell 5420', 'N° Serial': '' })], [equipo()]);
    expect(r.tipo).toBe('cambia');
    expect(r.cambios).toEqual([{ field: 'nombre', from: 'Portátil Dell', to: 'Portátil Dell 5420' }]);
  });
  it('no saca de su puesto ni da de baja desde el Excel', () => {
    const [r] = clasificarFilas([fila({ Estado: 'De Baja', 'Persona Encargada': 'Otra' })], [equipo({ puestoId: 'p1', estado: 'En Uso', personaEncargada: 'Diseño #1' })]);
    expect(r.tipo).toBe('igual');
    expect(r.warnings).toHaveLength(2);
  });
  it('lo repetido dentro del archivo no se importa dos veces', () => {
    const r = clasificarFilas([nueva('N-1', 'S-001'), nueva('N-1', 'S-002'), nueva('N-3', 'S-001')], []);
    expect(r.map(x => x.tipo)).toEqual(['nuevo', 'error', 'error']);
  });
  it('avisa si el Nº es de un equipo y el serial de otro', () => {
    const [r] = clasificarFilas([fila({ 'N° Serial': 'ZZZ999' })], [equipo(), equipo({ id: 'e2', numeroInventario: 'X-2', numeroSerial: 'ZZZ999' })]);
    expect(r.tipo).toBe('error');
  });
  it('"N/A" no identifica: dos equipos sin serial no son el mismo', () => {
    const r = clasificarFilas([nueva('N-1', 'N/A'), nueva('N-2', 'N/A')], [equipo({ numeroSerial: 'N/A' })]);
    expect(r.map(x => x.tipo)).toEqual(['nuevo', 'nuevo']);
  });
  it('reintentar tras un corte: lo ya guardado sale igual', () => {
    const f = nueva('N-7', 'S-777');
    const guardado = { id: 'x', ...f, fechaIngreso: fecha };
    expect(clasificarFilas([f], [guardado])[0].tipo).toBe('igual');
  });
  it('un equipo nuevo en De Baja no se crea', () => {
    expect(clasificarFilas([fila({ Estado: 'De Baja' })], [])[0].tipo).toBe('error');
  });
});

describe('excelDateToISO', () => {
  it('lee día/mes/año, como se escribe aquí', () => {
    expect(excelDateToISO('05/03/2025')).toBe('2025-03-05');
    expect(excelDateToISO('5-3-25')).toBe('2025-03-05');
    expect(excelDateToISO('03/25/2025')).toBe('2025-03-25');
    expect(excelDateToISO('2025-03-05')).toBe('2025-03-05');
  });
  it('rechaza lo que no es una fecha', () => {
    expect(excelDateToISO('31/02/2025')).toBe('');
    expect(excelDateToISO('pendiente')).toBe('');
  });
});

it('parseRow quita el apóstrofe que pone Exportar', () => {
  expect(fila({ Nombre: "'+Monitor" }).nombre).toBe('+Monitor');
});
