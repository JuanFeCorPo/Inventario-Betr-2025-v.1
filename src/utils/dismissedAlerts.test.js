import { describe, it, expect } from 'vitest';
import { isAlertDismissed, ALERT_REAPPEAR_AFTER_MS } from './dismissedAlerts';

const NOW = Date.now();

describe('isAlertDismissed', () => {
  it('no está descartada si nunca se descartó', () => {
    expect(isAlertDismissed({}, { id: 'stale-items' }, NOW)).toBe(false);
  });

  it('sigue oculta justo después de descartarla', () => {
    const map = { 'stale-items': { en: NOW, cantidad: null } };
    expect(isAlertDismissed(map, { id: 'stale-items' }, NOW)).toBe(true);
  });

  it('sigue oculta a los 14 días', () => {
    const map = { 'stale-items': { en: NOW - 14 * 24 * 60 * 60 * 1000, cantidad: null } };
    expect(isAlertDismissed(map, { id: 'stale-items' }, NOW)).toBe(true);
  });

  it('vuelve a aparecer a los 15 días', () => {
    const map = { 'stale-items': { en: NOW - ALERT_REAPPEAR_AFTER_MS, cantidad: null } };
    expect(isAlertDismissed(map, { id: 'stale-items' }, NOW)).toBe(false);
  });

  it('no afecta a otras alertas con id distinto', () => {
    const map = { 'stale-items': { en: NOW, cantidad: null } };
    expect(isAlertDismissed(map, { id: 'oos-UPS' }, NOW)).toBe(false);
  });

  it('vuelve antes si aumentan los casos, no si bajan', () => {
    const map = { 'stale-items': { en: NOW, cantidad: 3 } };
    expect(isAlertDismissed(map, { id: 'stale-items', cantidad: 3 }, NOW)).toBe(true);
    expect(isAlertDismissed(map, { id: 'stale-items', cantidad: 2 }, NOW)).toBe(true);
    expect(isAlertDismissed(map, { id: 'stale-items', cantidad: 4 }, NOW)).toBe(false);
  });
});
