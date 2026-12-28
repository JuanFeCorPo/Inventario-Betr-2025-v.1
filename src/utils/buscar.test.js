import { describe, it, expect } from 'vitest';
import { coincide, camposEquipo, buscarTodo } from './buscar';

const puesto = { id: 'p3', nombre: 'Optimización #3', area: 'Operaciones', grupo: 'Sala 1', personas: [{ nombre: 'Camila Demo', correo: 'camila@betrmedia.com' }] };
const portatil = { id: 'e1', nombre: 'Portátil HP 240 G8', numeroInventario: 'BM-INV-0012', categoria: 'Laptops', puestoId: 'p3', personaEncargada: 'Optimización #3' };
const mouse = { id: 'e2', nombre: 'Mouse Genius', numeroInventario: 'BM-INV-0120', categoria: 'Periféricos', personaEncargada: 'Betrmedia' };

describe('coincide', () => {
  it('ignora tildes, mayúsculas y el orden de las palabras', () => {
    expect(coincide('portatil', ['Portátil HP'])).toBe(true);
    expect(coincide('hp 240 PORTÁTIL', ['Portátil HP 240 G8'])).toBe(true);
    expect(coincide('hp lenovo', ['Portátil HP 240 G8'])).toBe(false);
  });
  it('un término vacío coincide con todo', () => { expect(coincide('  ', [])).toBe(true); });
  it('encuentra un equipo por la persona de su puesto', () => {
    expect(coincide('camila', camposEquipo(portatil, puesto))).toBe(true);
    expect(coincide('camila', camposEquipo(mouse))).toBe(false);
  });
});

describe('buscarTodo', () => {
  const datos = { items: [mouse, portatil], puestos: [puesto], tickets: [{ id: 't1', codigo: 'T-1', categoria: 'internet', estado: 'recibido', creadoPor: { nombre: 'Camila Demo' }, descripcion: 'sin red' }] };
  it('agrupa por tipo y deja por fuera lo que no coincide', () => {
    expect(buscarTodo('camila', datos).map(g => [g.tipo, g.total])).toEqual([['ticket', 1], ['puesto', 1], ['equipo', 1]]);
    expect(buscarTodo('zzz', datos)).toEqual([]);
    expect(buscarTodo('', datos)).toEqual([]);
  });
  it('recorta los resultados pero dice el total, con el código exacto primero', () => {
    const items = [...Array(9)].map((_, i) => ({ id: `m${i}`, nombre: 'Mouse', numeroInventario: `BM-${i}` }));
    const [g] = buscarTodo('mouse', { items }, 4);
    expect(g.resultados).toHaveLength(4);
    expect(g.total).toBe(9);
    expect(buscarTodo('bm-1', { items: [{ id: 'a', nombre: 'A', numeroInventario: 'BM-10' }, { id: 'b', nombre: 'Z', numeroInventario: 'BM-1' }] })[0].resultados[0].id).toBe('b');
  });
});

describe('orden de los puestos', () => {
  it('primero el que se llama así, luego los que coinciden por su equipo de trabajo', () => {
    const puestos = [{ id: 'a', nombre: 'Analista #1', grupo: 'Diseño' }, { id: 'b', nombre: 'Diseño #2', grupo: 'Diseño' }];
    expect(buscarTodo('diseño', { puestos })[0].resultados.map(r => r.id)).toEqual(['b', 'a']);
  });
});
