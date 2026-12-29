// ─────────────────────────────────────────────
//  src/utils/dismissedAlerts.js
//  Una alerta descartada (con la X, solo un Administrador) se oculta por 15 días.
//  Vuelve antes si aumentan los casos: hay algo nuevo que nadie ha visto.
// ─────────────────────────────────────────────

export const ALERT_REAPPEAR_AFTER_MS = 15 * 24 * 60 * 60 * 1000;

// `dismissedMap`: { [alertId]: { en: millis, cantidad } }, ver useDismissedAlerts.
// Las descartadas antes de guardar la cantidad solo cuentan el tiempo.
export function isAlertDismissed(dismissedMap, alerta, now = Date.now()) {
  const d = dismissedMap[alerta.id];
  if (!d || (now - d.en) >= ALERT_REAPPEAR_AFTER_MS) return false;
  return d.cantidad == null || (alerta.cantidad ?? 0) <= d.cantidad;
}
