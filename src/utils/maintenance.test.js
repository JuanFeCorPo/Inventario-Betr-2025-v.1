import { describe, it, expect } from 'vitest';
import { getMaintenanceInfo, groupMaintenanceByUrgency, countOverdueMaintenance, getUpcomingMaintenance, summarizeOverdue, proximoTrasRegistrar, olvidadosPorArchivo } from './maintenance';

const ts = (date) => ({ toDate: () => date });
const daysAgo = (n) => ts(new Date(Date.now() - n * 86_400_000));
const NOW = new Date();
// Años sin mes programado: ahí (y solo ahí) cuenta la frecuencia
const Y = NOW.getFullYear();
const sinPlan = (y = Y) => Object.fromEntries([-3, -2, -1, 0, 1, 2, 3].map(d => [y + d, { plan: [] }]));

function makeItem(overrides = {}) {
  return {
    id: Math.random().toString(36).slice(2),
    nombre: 'Laptop de prueba',
    categoria: 'Laptops',
    estado: 'En Uso',
    createdAt: daysAgo(400),
    cronograma: sinPlan(),
    ...overrides,
  };
}

describe('getMaintenanceInfo', () => {
  it('devuelve null para categorías sin mantenimiento programado', () => {
    expect(getMaintenanceInfo(makeItem({ categoria: 'Periféricos' }))).toBeNull();
  });

  it('devuelve null para equipos dados de baja', () => {
    expect(getMaintenanceInfo(makeItem({ estado: 'De Baja' }))).toBeNull();
  });

  it('devuelve null para equipos fuera de servicio (dañados, sin mantenimiento previsto)', () => {
    expect(getMaintenanceInfo(makeItem({ estado: 'Fuera de Servicio', ultimoMantenimiento: daysAgo(200) }))).toBeNull();
  });

  it('devuelve null para equipos excluidos manualmente (backup sin uso)', () => {
    const enBackup = makeItem({ estado: 'Disponible', sinMantenimiento: true, ultimoMantenimiento: daysAgo(200) });
    expect(getMaintenanceInfo(enBackup)).toBeNull();
  });

  it('sigue calculando si sinMantenimiento es false o no está definido', () => {
    expect(getMaintenanceInfo(makeItem({ sinMantenimiento: false, ultimoMantenimiento: daysAgo(200) }), NOW).urgencia).toBe('vencido');
    expect(getMaintenanceInfo(makeItem({ ultimoMantenimiento: daysAgo(200) }), NOW).urgencia).toBe('vencido');
  });

  it('devuelve null si no hay fecha base (ni ultimoMantenimiento, ni fechaIngreso, ni createdAt)', () => {
    expect(getMaintenanceInfo(makeItem({ createdAt: undefined }))).toBeNull();
  });

  it('usa fechaIngreso/createdAt como base cuando nunca se ha hecho mantenimiento', () => {
    const item = makeItem({ createdAt: daysAgo(200) });
    const info = getMaintenanceInfo(item, NOW);
    expect(info.urgencia).toBe('vencido');
    expect(info.diasRestantes).toBeLessThan(0);
  });

  it('usa ultimoMantenimiento como base cuando existe, ignorando fechaIngreso', () => {
    const item = makeItem({ createdAt: daysAgo(400), ultimoMantenimiento: daysAgo(10) });
    const info = getMaintenanceInfo(item, NOW);
    expect(info.urgencia).toBe('proximo');
    expect(info.diasRestantes).toBeGreaterThan(30);
  });

  it('respeta frecuenciaMantenimientoMeses editable por equipo', () => {
    const item = makeItem({ ultimoMantenimiento: daysAgo(95), frecuenciaMantenimientoMeses: 3 });
    const info = getMaintenanceInfo(item, NOW);
    expect(info.urgencia).toBe('vencido');
  });

  it('clasifica correctamente los umbrales de urgencia', () => {
    const vencido = getMaintenanceInfo(makeItem({ ultimoMantenimiento: daysAgo(200) }), NOW);
    const estaSemana = getMaintenanceInfo(makeItem({ ultimoMantenimiento: daysAgo(178) }), NOW); // vence en ~2 días
    const esteMes = getMaintenanceInfo(makeItem({ ultimoMantenimiento: daysAgo(165) }), NOW); // vence en ~15 días
    const proximo = getMaintenanceInfo(makeItem({ ultimoMantenimiento: daysAgo(30) }), NOW);

    expect(vencido.urgencia).toBe('vencido');
    expect(estaSemana.urgencia).toBe('esta-semana');
    expect(esteMes.urgencia).toBe('este-mes');
    expect(proximo.urgencia).toBe('proximo');
  });
});

describe('groupMaintenanceByUrgency', () => {
  it('agrupa solo los equipos aplicables y omite grupos vacíos', () => {
    const items = [
      makeItem({ categoria: 'Periféricos' }), // no aplica
      makeItem({ ultimoMantenimiento: daysAgo(200) }), // vencido
      makeItem({ categoria: 'CPU', ultimoMantenimiento: daysAgo(190) }), // vencido
      makeItem({ estado: 'Fuera de Servicio', ultimoMantenimiento: daysAgo(500) }), // dañado, no aplica
    ];
    const groups = groupMaintenanceByUrgency(items, NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe('vencido');
    expect(groups[0].rows).toHaveLength(2);
  });

  it('ordena por fecha de vencimiento más próxima primero', () => {
    const masVencido = makeItem({ nombre: 'A', ultimoMantenimiento: daysAgo(300) });
    const menosVencido = makeItem({ nombre: 'B', ultimoMantenimiento: daysAgo(190) });
    const groups = groupMaintenanceByUrgency([menosVencido, masVencido], NOW);
    expect(groups[0].rows.map(r => r.item.nombre)).toEqual(['A', 'B']);
  });
});

describe('countOverdueMaintenance', () => {
  it('cuenta solo los equipos vencidos', () => {
    const items = [
      makeItem({ ultimoMantenimiento: daysAgo(200) }),
      makeItem({ ultimoMantenimiento: daysAgo(10) }),
      makeItem({ categoria: 'Periféricos' }),
    ];
    expect(countOverdueMaintenance(items, NOW)).toBe(1);
  });
});

describe('getUpcomingMaintenance', () => {
  it('devuelve solo los equipos aplicables, ordenados por fecha más próxima', () => {
    const masVencido  = makeItem({ nombre: 'A', ultimoMantenimiento: daysAgo(300) });
    const menosVencido = makeItem({ nombre: 'B', ultimoMantenimiento: daysAgo(190) });
    const noAplica    = makeItem({ nombre: 'C', categoria: 'Periféricos' });
    const resultado = getUpcomingMaintenance([noAplica, menosVencido, masVencido], 5, NOW);
    expect(resultado.map(r => r.item.nombre)).toEqual(['A', 'B']);
  });

  it('respeta el límite pedido', () => {
    const items = Array.from({ length: 8 }, (_, i) => makeItem({ nombre: `Equipo ${i}`, ultimoMantenimiento: daysAgo(180 + i) }));
    expect(getUpcomingMaintenance(items, 3, NOW)).toHaveLength(3);
  });
});

describe('getMaintenanceInfo — días de calendario', () => {
  // Último mantenimiento hace 6 meses exactos a mediodía: vence hoy.
  const venceHoy = (now) => {
    const base = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate(), 12, 0, 0);
    return { categoria: 'Laptops', estado: 'En Uso', cronograma: sinPlan(2026), ultimoMantenimiento: { toDate: () => base } };
  };

  it('vence hoy da 0 días aunque ya haya pasado la hora', () => {
    const tarde = new Date(2026, 9, 9, 18, 30);
    const info = getMaintenanceInfo(venceHoy(tarde), tarde);
    expect(info.diasRestantes).toBe(0);
    expect(info.urgencia).toBe('esta-semana');
  });

  it('vence hoy da 0 días también en la mañana', () => {
    const manana = new Date(2026, 9, 9, 7, 0);
    expect(getMaintenanceInfo(venceHoy(manana), manana).diasRestantes).toBe(0);
  });

  it('ayer cuenta como vencido hace 1 día', () => {
    const now = new Date(2026, 9, 10, 9, 0);
    const item = venceHoy(new Date(2026, 9, 9));
    expect(getMaintenanceInfo(item, now).diasRestantes).toBe(-1);
  });
});

describe('summarizeOverdue', () => {
  // Último mantenimiento hace 6 meses + `dias` días: vencido hace `dias` días (frecuencia por defecto: 6 meses).
  const conVencimiento = (now, dias) => {
    const base = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate() - dias, 12, 0, 0);
    return { categoria: 'Laptops', estado: 'En Uso', cronograma: sinPlan(2026), ultimoMantenimiento: ts(base) };
  };
  const hoy = new Date(2026, 9, 20, 10, 0);

  it('cuenta los vencidos y da los días del más antiguo', () => {
    const items = [conVencimiento(hoy, 12), conVencimiento(hoy, 562), conVencimiento(hoy, 3), conVencimiento(hoy, -40)];
    const dias = items.map(i => getMaintenanceInfo(i, hoy).diasRestantes);
    const res = summarizeOverdue(items, hoy);
    expect(res.vencidos).toBe(3);
    expect(res.masAntiguoDias).toBe(-Math.min(...dias));       // el peor = el de menor días restantes
    expect(res.masAntiguoDias).toBeGreaterThan(555);           // ≈ 562 (los meses no miden igual)
    expect(res.masAntiguoDias).toBeLessThan(570);
  });

  it('sin vencidos devuelve ceros', () => {
    expect(summarizeOverdue([conVencimiento(hoy, -10)], hoy)).toEqual({ vencidos: 0, masAntiguoDias: 0 });
    expect(summarizeOverdue([], hoy)).toEqual({ vencidos: 0, masAntiguoDias: 0 });
  });
});

describe('proximoTrasRegistrar', () => {
  const hoy = new Date(2026, 6, 1, 9);
  const cpu = { categoria: 'CPU', estado: 'En Uso', fechaIngreso: ts(new Date(2025, 0, 5, 12)) };
  const dmy = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  it('hecho lo de este año, sigue el mes programado del próximo', () => {
    expect(dmy(proximoTrasRegistrar(cpu, '2026-07-01', hoy))).toEqual([2027, 6, 30]);
  });
  it('sin mes programado, suma la frecuencia (mediodía local, sin correrse un día)', () => {
    expect(dmy(proximoTrasRegistrar({ ...cpu, cronograma: sinPlan(2026), frecuenciaMantenimientoMeses: 6 }, '2026-03-10', hoy))).toEqual([2026, 9, 10]);
  });
  it('si ya había uno más reciente, no lo mueve atrás', () => {
    expect(dmy(proximoTrasRegistrar({ ...cpu, cronograma: sinPlan(2026), ultimoMantenimiento: ts(new Date(2026, 4, 1, 12)) }, '2026-01-15', hoy))).toEqual([2026, 11, 1]);
  });
});

describe('manda el cronograma', () => {
  const dia = (y, m, d) => new Date(y, m - 1, d, 12);
  const cpu = (extra = {}) => ({ categoria: 'CPU', nombre: 'CPU', estado: 'En Uso', fechaIngreso: ts(dia(2025, 1, 5)), ...extra });
  const info = (item, hoy) => { const i = getMaintenanceInfo(item, hoy); return [i.proximaFecha.getFullYear(), i.proximaFecha.getMonth() + 1, i.proximaFecha.getDate(), i.diasRestantes < 0]; };
  it('vence al terminar el mes programado, no antes', () => {
    const it = cpu({ ultimoMantenimiento: ts(dia(2025, 6, 10)) });
    expect(info(it, dia(2026, 6, 30))).toEqual([2026, 6, 30, false]);
    expect(info(it, dia(2026, 7, 1))).toEqual([2026, 6, 30, true]);
  });
  it('ejecutado en el año: al día, aunque se hiciera tarde o antes de tiempo', () => {
    for (const mes of [3, 6, 8]) expect(info(cpu({ ultimoMantenimiento: ts(dia(2026, mes, 5)) }), dia(2026, 12, 28))).toEqual([2027, 6, 30, false]);
  });
  it('un mantenimiento reciente no vence por la frecuencia si el año tiene mes programado', () => {
    expect(info(cpu({ ultimoMantenimiento: ts(dia(2026, 1, 5)), frecuenciaMantenimientoMeses: 3 }), dia(2026, 12, 28))[3]).toBe(false);
  });
  it('con dos meses programados, cada uno se cumple aparte', () => {
    const it = cpu({ cronograma: { 2026: { plan: [2, 8] } }, ultimoMantenimiento: ts(dia(2026, 2, 5)) });
    expect(info(it, dia(2026, 7, 1))).toEqual([2026, 8, 31, false]);
    expect(info(it, dia(2026, 9, 1))).toEqual([2026, 8, 31, true]);
  });
  it('lo que quedó sin hacer el año pasado sigue vencido', () => {
    expect(info(cpu({ ultimoMantenimiento: ts(dia(2025, 6, 5)) }), dia(2027, 1, 10))).toEqual([2026, 6, 30, true]);
  });
  it('llegó después de junio: toca el junio siguiente, y no se le cobra lo de antes de llegar', () => {
    expect(info(cpu({ fechaIngreso: ts(dia(2026, 8, 1)) }), dia(2026, 12, 28))).toEqual([2027, 6, 30, false]);
    expect(info(cpu({ fechaIngreso: ts(dia(2026, 4, 1)), cronograma: { 2026: { plan: [1, 9] } } }), dia(2026, 5, 1))).toEqual([2026, 9, 30, false]);
  });
  it('servidores y NAS también, aunque su categoría sea otra', () => {
    expect(getMaintenanceInfo({ ...cpu(), categoria: 'Otros', nombre: 'NAS Synology' }, dia(2026, 12, 28)).urgencia).toBe('vencido');
  });
});

describe('olvidadosPorArchivo', () => {
  it('solo los que salieron de un puesto archivado sin volver a pedir mantenimiento', () => {
    const base = { sinMantenimiento: true, sinMantenimientoPorArchivo: true, estado: 'En Uso' };
    const items = [{ id: 'activo', ...base, puestoId: 'p1' }, { id: 'stock', ...base }, { id: 'archivado', ...base, puestoId: 'p9' },
      { id: 'a-mano', sinMantenimiento: true, estado: 'En Uso' }, { id: 'baja', ...base, estado: 'De Baja' }];
    expect(olvidadosPorArchivo(items, [{ id: 'p9' }]).map(i => i.id)).toEqual(['activo', 'stock']);
  });
});
