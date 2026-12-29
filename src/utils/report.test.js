import { describe, it, expect } from 'vitest';
import { unirGemelos, delPeriodo } from './report';

const e = (extra) => ({ user: 'a@x', timestamp: { toMillis: () => extra.t }, ...extra });

describe('unirGemelos', () => {
  it('la misma acción escrita en el equipo y en el puesto sale una vez, con el puesto', () => {
    const r = unirGemelos([e({ t: 1000, equipoId: 'e1', deEquipo: true }), e({ t: 1003, equipoId: 'e1', puestoNombre: 'Diseño #1' })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ deEquipo: true, puestoNombre: 'Diseño #1' });
  });
  it('un traslado toca dos puestos', () => {
    const r = unirGemelos([e({ t: 1, equipoId: 'e1', deEquipo: true }), e({ t: 2, equipoId: 'e1', puestoNombre: 'A' }), e({ t: 3, equipoId: 'e1', puestoNombre: 'B' })]);
    expect(r.map(x => x.puestoNombre)).toEqual(['A / B']);
  });
  it('con registroId solo se unen los del mismo registro', () => {
    const r = unirGemelos([e({ t: 1, equipoId: 'e1', deEquipo: true, registroId: 'r1' }), e({ t: 1, equipoId: 'e1', registroId: 'r2', puestoNombre: 'A' })]);
    expect(r).toHaveLength(2);
  });
  it('lo que es solo del puesto se queda', () => {
    expect(unirGemelos([e({ t: 1, puestoNombre: 'A' })])).toHaveLength(1);
  });
});

describe('delPeriodo', () => {
  const f = (ms) => ({ toMillis: () => ms });
  it('manda la fecha del trabajo, no el día en que se registró', () => {
    const marzo = { id: 'a', fecha: f(100), timestamp: f(900) };
    const hoy = { id: 'b', timestamp: f(900) };
    const baja = { id: 'c', fechaBaja: f(120), timestamp: f(950) };
    expect(delPeriodo([marzo, hoy, baja], 50, 200).map(x => x.id)).toEqual(['c', 'a']);
    expect(delPeriodo([marzo, hoy, baja], 800, 1000).map(x => x.id)).toEqual(['b']);
  });
});
