import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatFecha, formatFechaHora, hoyLocal, haceUnMesLocal } from './format';
import { fechaDeISO, diaDeTimestamp, isoDeTimestamp } from './format';

describe('formatFecha', () => {
  it('usa día/mes/año (es-CO)', () => {
    expect(formatFecha(new Date(2026, 9, 9))).toBe('9/10/2026');
  });
  it('devuelve guion sin fecha', () => {
    expect(formatFecha(null)).toBe('—');
  });
});

describe('formatFechaHora', () => {
  it('incluye la fecha en es-CO', () => {
    expect(formatFechaHora(new Date(2026, 9, 9, 15, 4))).toMatch(/^9\/10\/2026/);
  });
  it('devuelve vacío sin fecha', () => {
    expect(formatFechaHora(undefined)).toBe('');
  });
});

describe('hoyLocal / haceUnMesLocal', () => {
  afterEach(() => vi.useRealTimers());

  it('da el día local aunque ya sea de noche (UTC ya cambió de día)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 23, 30)); // 9 oct, 11:30 p. m. hora local
    expect(hoyLocal()).toBe('2026-10-09');
  });

  it('rellena con ceros mes y día', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 8, 0));
    expect(hoyLocal()).toBe('2026-01-05');
  });

  it('haceUnMesLocal resta un mes calendario', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 9, 12, 0));
    expect(haceUnMesLocal()).toBe('2026-09-09');
  });
});

describe('días sin hora', () => {
  const ts = (d) => ({ toDate: () => d });
  it('el día elegido vuelve igual', () => {
    expect(isoDeTimestamp(ts(fechaDeISO('2026-12-28')))).toBe('2026-12-28');
  });
  it('lee bien lo guardado antes a medianoche UTC', () => {
    expect(isoDeTimestamp(ts(new Date('2026-12-28')))).toBe('2026-12-28');
    expect(diaDeTimestamp(ts(new Date('2026-12-28'))).getDate()).toBe(28);
  });
  it('una hora real no se mueve de día', () => {
    expect(isoDeTimestamp(ts(new Date(2026, 11, 28, 21, 15)))).toBe('2026-12-28');
  });
  it('sin fecha', () => { expect(isoDeTimestamp(undefined)).toBe(''); expect(diaDeTimestamp(null)).toBe(null); });
});
