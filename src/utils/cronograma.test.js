import { describe, it, expect } from 'vitest';
import {
  alternarMes, eventosPorEquipo, fechaSugerida, filasCronograma, resumenCronograma,
} from './cronograma';
import { planPorDefecto } from './maintenance';

const dia = (y, m, d) => new Date(y, m - 1, d, 12);
const ts = (y, m, d) => ({ toDate: () => dia(y, m, d), toMillis: () => dia(y, m, d).getTime() });
const cpu = (id, extra = {}) => ({ id, nombre: 'CPU', categoria: 'CPU', estado: 'En Uso', numeroInventario: `BM-INV-000${id}`, fechaIngreso: ts(2025, 1, 5), ...extra });
const puestos = [{ id: 'p2', nombre: 'Optimización #10', area: 'Operaciones', grupo: 'Opt', grupoOrden: 1 }, { id: 'p1', nombre: 'Optimización #2', area: 'Operaciones', grupo: 'Opt', grupoOrden: 1 }];
const prev = (f, descripcion, extra = {}) => ({ tipo: 'preventivo', fecha: f, descripcion, ...extra });
const armar = (items, eq = new Map(), pu = new Map(), anio = 2026) => {
  const eventos = eventosPorEquipo(items, eq, pu);
  return { eventos, filas: filasCronograma({ items, puestos, eventos, anio }) };
};

describe('cronograma', () => {
  it('lo registrado en el puesto sale en su mes, una sola vez aunque esté también en el equipo', () => {
    const items = [cpu(1, { puestoId: 'p1', ultimoMantenimiento: ts(2026, 8, 5) })];
    const h = prev(ts(2026, 8, 5), 'Limpieza interna.');
    const { filas } = armar(items, new Map([[1, [h]]]), new Map([['p1', [{ ...h, equipoId: 1 }]]]));
    expect([...filas[0].hechos]).toEqual([[8, ['Limpieza interna.']]]);
    expect(filas[0]).toMatchObject({ nombre: 'Optimización #2', plan: [6], observaciones: [{ mes: 8, texto: 'Limpieza interna.' }] });
  });
  it('un registro del puesto se queda con el equipo que lo recibió, aunque ya no esté ahí', () => {
    const items = [cpu(1), cpu(2, { puestoId: 'p1' })];
    const { filas } = armar(items, new Map(), new Map([['p1', [prev(ts(2026, 3, 1), 'x', { equipoId: 1 }), prev(ts(2026, 4, 1), 'y')]]]));
    expect(filas.map(f => [f.item.id, [...f.hechos.keys()]])).toEqual([[2, [4]], [1, [3]]]);
  });
  it('lo anulado no cuenta', () => {
    const items = [cpu(1, { puestoId: 'p1' })];
    const h = prev(ts(2026, 3, 5), 'Error', { anulado: { por: 'x', motivo: 'mes equivocado' } });
    const { filas } = armar(items, new Map([[1, [h, prev(ts(2026, 6, 2), 'Bueno')]]]), new Map([['p1', [{ ...h, equipoId: 1 }]]]));
    expect([...filas[0].hechos.keys()]).toEqual([6]);
  });
  it('solo cuenta el año pedido', () => {
    const { filas } = armar([cpu(1, { ultimoMantenimiento: ts(2025, 8, 5) })]);
    expect(filas[0].hechos.size).toBe(0);
  });
  it('orden y nombres: puestos, sin puesto, backup, fuera de servicio, de baja con algo en el año', () => {
    const { filas } = armar([
      cpu(1, { estado: 'De Baja', ultimoMantenimiento: ts(2026, 1, 9) }), cpu(2, { estado: 'De Baja', ultimoMantenimiento: ts(2025, 1, 9) }),
      cpu(3, { estado: 'Fuera de Servicio' }), cpu(4, { personaEncargada: 'Betrmedia ' }), cpu(5, { personaEncargada: 'Julian' }),
      cpu(6, { puestoId: 'p2', categoria: 'Laptops' }), cpu(7, { puestoId: 'p1' }), { ...cpu(8), categoria: 'Monitores' },
    ]);
    expect(filas.map(f => f.nombre)).toEqual(['Optimización #2', 'Optimización #10 - Portátil', 'Julian - CPU', 'CPU - Backup', 'CPU - Fuera de servicio', 'CPU - De baja']);
    expect(filas.map(f => f.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(resumenCronograma(filas)).toEqual({ programados: 4, ejecutados: 1, faltan: 4 });
  });
  it('junio por defecto, salvo backup, fuera de servicio o llegado después', () => {
    expect(planPorDefecto(cpu(1), 2026)).toEqual([6]);
    expect(planPorDefecto(cpu(1, { sinMantenimiento: true }), 2026)).toEqual([]);
    expect(planPorDefecto(cpu(1, { fechaIngreso: ts(2026, 7, 2) }), 2026)).toEqual([]);
    expect(planPorDefecto(cpu(1, { fechaIngreso: ts(2026, 6, 30) }), 2026)).toEqual([6]);
  });
  it('meses y fechas', () => {
    expect(alternarMes([6], 1)).toEqual([1, 6]);
    expect(alternarMes([1, 6], 6)).toEqual([1]);
    expect(fechaSugerida(2026, 8, dia(2026, 12, 28))).toBe('2026-08-01');
    expect(fechaSugerida(2026, 12, dia(2026, 12, 28))).toBeNull();
  });
  it('la programación guardada manda sobre junio, y el servidor sale aunque sea de otra categoría', () => {
    const { filas } = armar([cpu(1, { puestoId: 'p1', cronograma: { 2026: { plan: [1, 6] } } }), { ...cpu(2), categoria: 'Otros', nombre: 'NAS' }]);
    expect(filas.map(f => [f.nombre, f.plan])).toEqual([['Optimización #2', [1, 6]], ['NAS', [6]]]);
  });
});
