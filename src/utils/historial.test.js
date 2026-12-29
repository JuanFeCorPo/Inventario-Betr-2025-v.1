import { describe, it, expect } from 'vitest';
import { cambiosLegibles, esElMismo, faltantesEnPuestos, sePuedeAnular, soloCambios, ultimoTrasAnular, vigentes } from './historial';

const ts = (iso) => { const d = new Date(`${iso}T12:00:00`); return { toDate: () => d, toMillis: () => d.getTime() }; };
const prev = (iso, extra = {}) => ({ id: iso, tipo: 'preventivo', fecha: ts(iso), timestamp: ts('2026-12-29'), descripcion: 'Limpieza', ...extra });

describe('esElMismo', () => {
  it('por registroId, aunque el texto coincida con otro', () => {
    expect(esElMismo({ registroId: 'a' }, { registroId: 'a' })).toBe(true);
    expect(esElMismo(prev('2026-03-01', { registroId: 'a' }), prev('2026-03-01', { registroId: 'b' }))).toBe(false);
    expect(esElMismo(prev('2026-03-01', { registroId: 'a' }), prev('2026-03-01'))).toBe(false);
  });
  it('los anteriores, por tipo, día y descripción', () => {
    expect(esElMismo(prev('2026-03-01'), prev('2026-03-01', { descripcion: ' Limpieza ' }))).toBe(true);
    expect(esElMismo(prev('2026-03-01'), prev('2026-03-02'))).toBe(false);
    expect(esElMismo(prev('2026-03-01'), prev('2026-03-01', { tipo: 'correctivo' }))).toBe(false);
  });
});

describe('ultimoTrasAnular', () => {
  const malo = prev('2026-12-20');
  it('vuelve al preventivo anterior que sigue vigente', () => {
    const r = ultimoTrasAnular(ts('2026-12-20'), [prev('2026-01-10'), prev('2026-06-15'), malo], [malo]);
    expect(r.toMillis()).toBe(ts('2026-06-15').toMillis());
  });
  it('no toca nada si mandaba otra fecha o si no es un preventivo', () => {
    expect(ultimoTrasAnular(ts('2026-12-25'), [malo], [malo])).toBeUndefined();
    const c = prev('2026-12-20', { tipo: 'correctivo' });
    expect(ultimoTrasAnular(ts('2026-12-20'), [c], [c])).toBeUndefined();
  });
  it('dos el mismo día: anular uno deja el otro', () => {
    const otro = prev('2026-12-20', { id: 'otro' });
    expect(ultimoTrasAnular(ts('2026-12-20'), [otro, malo], [malo]).toMillis()).toBe(ts('2026-12-20').toMillis());
  });
  it('usa la fecha que tenía antes si es anterior al historial', () => {
    const m = prev('2026-12-20', { ultimoAntes: ts('2025-05-02') });
    expect(ultimoTrasAnular(ts('2026-12-20'), [m], [m]).toMillis()).toBe(ts('2025-05-02').toMillis());
  });
  it('no vuelve a una fecha que también se anuló', () => {
    const viejo = prev('2026-10-01', { anulado: { por: 'x' } });
    const m = prev('2026-12-20', { ultimoAntes: ts('2026-10-01') });
    expect(ultimoTrasAnular(ts('2026-12-20'), [viejo, m], [m])).toBeNull();
  });
  it('cuenta los registros viejos que solo tienen texto', () => {
    const viejo = { action: 'Mantenimiento preventivo realizado.\nLimpieza', timestamp: ts('2025-11-03') };
    expect(ultimoTrasAnular(ts('2026-12-20'), [viejo, malo], [malo]).toMillis()).toBe(ts('2025-11-03').toMillis());
  });
});

describe('anulables y vigentes', () => {
  it('solo mantenimientos y novedades sin anular', () => {
    expect(sePuedeAnular(prev('2026-01-01'))).toBe(true);
    expect(sePuedeAnular(prev('2026-01-01', { anulado: {} }))).toBe(false);
    expect(sePuedeAnular({ id: 'x', tipo: 'cambio' })).toBe(false);
    expect(vigentes([prev('2026-01-01'), prev('2026-01-02', { anulado: {} })])).toHaveLength(1);
  });
});

describe('soloCambios', () => {
  it('no manda lo que el formulario trajo y nadie tocó', () => {
    const antes = { id: '1', nombre: 'CPU', estado: 'Disponible', ultimoMantenimiento: { seconds: 5 }, observaciones: undefined, sinMantenimiento: undefined };
    const ahora = { ...antes, observaciones: 'Ventana', sinMantenimiento: false };
    expect(soloCambios(antes, ahora)).toEqual({ observaciones: 'Ventana' });
  });
  it('vaciar un campo sí es un cambio', () => {
    expect(soloCambios({ cargador: 'C1' }, { cargador: '' })).toEqual({ cargador: '' });
  });
});

describe('cambiosLegibles', () => {
  it('usa nombres claros y quita los que no cambian nada', () => {
    expect(cambiosLegibles([
      { field: 'ultimoMantenimiento', from: '1/1/2026', to: '2/2/2026' },
      { field: 'sinMantenimiento', from: '', to: false },
      { field: 'sinMantenimiento', from: false, to: true },
    ])).toEqual([
      { campo: 'Último mantenimiento', de: '1/1/2026', a: '2/2/2026' },
      { campo: 'Sin mantenimiento', de: '', a: 'Sí' },
    ]);
  });
});

describe('faltantesEnPuestos', () => {
  const en = (iso, extra) => prev(iso, { timestamp: ts(iso), ...extra });
  const buscar = (items, deEquipos, dePuestos) => faltantesEnPuestos(items, new Map(Object.entries(deEquipos)), new Map(Object.entries(dePuestos))).map(f => `${f.registro.id}→${f.puestoId}`);
  const e1 = { id: 'e1', puestoId: 'p1' };
  it('solo lo que no tiene gemelo en la hoja', () => {
    const deEquipos = { e1: [en('2026-03-01'), en('2026-04-01'), en('2026-05-01', { registroId: 'r', puestoId: 'p1' })] };
    expect(buscar([e1], deEquipos, { p1: [en('2026-03-01', { equipoId: 'e1' })] })).toEqual(['2026-04-01→p1']);
  });
  it('no trae anulados, importados, tickets, cambios ni equipos sin puesto', () => {
    const deEquipos = { e1: [en('2026-03-01', { anulado: {} }), en('2026-03-02', { importado: true }), en('2026-03-03', { action: 'Mantenimiento correctivo (ticket T-0101-AAA).' }), { id: 'x', action: 'Equipo modificado.', timestamp: ts('2026-03-04') }], e2: [en('2026-03-01')] };
    expect(buscar([e1, { id: 'e2' }], deEquipos, { p1: [] })).toEqual([]);
  });
  it('va al puesto donde estaba el equipo al registrarlo', () => {
    const dePuestos = {
      p0: [{ tipo: 'cambio', equipoId: 'e1', retirado: { equipoId: 'e1' }, timestamp: ts('2026-06-01') }],
      p1: [{ tipo: 'cambio', equipoId: 'e1', timestamp: ts('2026-06-01') }],
    };
    expect(buscar([e1], { e1: [en('2026-05-01'), en('2026-07-01')] }, dePuestos)).toEqual(['2026-05-01→p0', '2026-07-01→p1']);
  });
  it('si llegó del stock, lo anterior no es del puesto', () => {
    expect(buscar([e1], { e1: [en('2026-05-01')] }, { p1: [{ tipo: 'cambio', equipoId: 'e1', timestamp: ts('2026-06-01') }] })).toEqual([]);
  });
});
