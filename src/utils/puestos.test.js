import { describe, it, expect } from 'vitest';
import {
  equiposDelPuesto, equipoPrincipal, ordenarPuestos, buscarEquiposAsignables,
  etiquetaEquipo, limpiarPersonas, correoValido, ubicacionEquipo, EN_STOCK, recientesPrimero, moverPersonas, nombresPersonas, archivadosRecientesPrimero, componentesSinCodigo, incluidoEn, esTodoEnUno, textoFalla, saleAlQuedar, mismoNombre,
} from './puestos';

const eq = (id, categoria, extra = {}) => ({ id, categoria, nombre: `${categoria} ${id}`, numeroInventario: `BM-INV-${id}`, estado: 'En Uso', ...extra });

describe('equiposDelPuesto', () => {
  const items = [
    eq('0003', 'Periféricos', { puestoId: 'p1' }),
    eq('0001', 'Monitores', { puestoId: 'p1' }),
    eq('0002', 'CPU', { puestoId: 'p1' }),
    eq('0004', 'CPU', { puestoId: 'p2' }),
    eq('0005', 'UPS', { puestoId: 'p1', estado: 'De Baja' }),
  ];
  it('solo los del puesto, sin bajas, CPU primero', () => {
    expect(equiposDelPuesto(items, 'p1').map(e => e.id)).toEqual(['0002', '0001', '0003']);
  });
});

describe('equipoPrincipal', () => {
  it('prefiere CPU, luego portátil', () => {
    expect(equipoPrincipal([eq('1', 'Monitores'), eq('2', 'Laptops'), eq('3', 'CPU')]).id).toBe('3');
    expect(equipoPrincipal([eq('1', 'Monitores'), eq('2', 'Laptops')]).id).toBe('2');
    expect(equipoPrincipal([eq('1', 'Monitores')])).toBeNull();
  });
});

describe('ordenarPuestos', () => {
  it('por área y con orden natural de números', () => {
    const out = ordenarPuestos([
      { nombre: 'Diseño #10', area: 'Operaciones' },
      { nombre: 'Coor. Contable', area: 'Administrativos' },
      { nombre: 'Diseño #2', area: 'Operaciones' },
    ]).map(p => p.nombre);
    expect(out).toEqual(['Diseño #2', 'Diseño #10', 'Coor. Contable']);
  });
});

describe('buscarEquiposAsignables', () => {
  const items = [
    eq('0599', 'Periféricos', { nombre: 'Teclado Logitech' }),
    eq('0600', 'Periféricos', { nombre: 'Mouse Logitech', puestoId: 'otro' }),
    eq('0601', 'Periféricos', { nombre: 'Mouse Genius' }),
    eq('0602', 'Periféricos', { nombre: 'Mouse viejo', estado: 'De Baja' }),
    eq('0603', 'Periféricos', { nombre: 'Mouse ya aquí', puestoId: 'p1' }),
  ];
  it('busca por número sin el prefijo', () => {
    expect(buscarEquiposAsignables(items, '599', 'p1').map(e => e.id)).toEqual(['0599']);
  });
  it('busca por nombre sin tildes, excluye bajas y los del mismo puesto; libres primero', () => {
    expect(buscarEquiposAsignables(items, 'MOUSE', 'p1').map(e => e.id)).toEqual(['0601', '0600']);
  });
  it('sin texto no devuelve nada', () => {
    expect(buscarEquiposAsignables(items, '  ', 'p1')).toEqual([]);
  });
});

describe('utilidades', () => {
  it('etiquetaEquipo', () => {
    expect(etiquetaEquipo({ nombre: 'Teclado', numeroInventario: 'BM-INV-0599' })).toBe('Teclado (BM-INV-0599)');
    expect(etiquetaEquipo({ nombre: 'Teclado', numeroInventario: '' })).toBe('Teclado');
  });
  it('limpiarPersonas quita filas vacías y normaliza el correo', () => {
    expect(limpiarPersonas([{ nombre: ' Carol ', correo: ' Carol@Betrmedia.com ' }, { nombre: '', correo: '' }]))
      .toEqual([{ nombre: 'Carol', correo: 'carol@betrmedia.com' }]);
  });
  it('correoValido acepta vacío', () => {
    expect(correoValido('')).toBe(true);
    expect(correoValido('x@y.co')).toBe(true);
    expect(correoValido('xy.co')).toBe(false);
  });
});

import { casillaDe, equiposPorCasilla, casillasVacias, noAplicaCasilla, resumenPuesto, grupoDe, agruparPuestos, candidatosParaCasilla } from './puestos';

describe('casillas F-MAN-02', () => {
  it('ubica cada equipo por categoría y nombre', () => {
    expect(casillaDe({ categoria: 'CPU' })).toBe('principal');
    expect(casillaDe({ categoria: 'Laptops' })).toBe('principal');
    expect(casillaDe({ categoria: 'Periféricos', nombre: 'Teclado Logitech' })).toBe('teclado');
    expect(casillaDe({ categoria: 'Periféricos', nombre: 'Mouse Genius' })).toBe('mouse');
    expect(casillaDe({ categoria: 'Periféricos', nombre: 'Pad mouse' })).toBe('mouse');
    expect(casillaDe({ categoria: 'Periféricos', nombre: 'Base refrigerante' })).toBe('accesorios');
    expect(casillaDe({ categoria: 'Audio', nombre: 'Audífonos HyperX' })).toBe('audifonos');
    expect(casillaDe({ categoria: 'Audio', nombre: 'Micrófono Boya' })).toBe('accesorios');
    expect(casillaDe({ categoria: 'Bases y Soportes', nombre: 'Soporte Monitor' })).toBe('accesorios');
    // Fijada a mano al asignarlo
    expect(casillaDe({ categoria: 'Periféricos', nombre: 'Combo inalámbrico', casilla: 'mouse' })).toBe('mouse');
  });
  it('agrupa por casilla y detecta las básicas vacías', () => {
    const eqs = [{ categoria: 'CPU' }, { categoria: 'Monitores' }, { categoria: 'Monitores' }];
    const por = equiposPorCasilla(eqs);
    expect(por.monitor).toHaveLength(2);
    expect(por.ups).toEqual([]);
    expect(casillasVacias(eqs)).toEqual(['teclado', 'mouse']);
    // Con portátil no le faltan monitor, teclado ni mouse
    expect(casillasVacias([{ categoria: 'Laptops' }])).toEqual([]);
    expect(casillasVacias([{ categoria: 'Monitores' }])).toEqual(['principal']);
  });
  it('un todo en uno no necesita monitor', () => {
    const resto = [{ categoria: 'Periféricos', nombre: 'Teclado' }, { categoria: 'Periféricos', nombre: 'Mouse' }];
    for (const nombre of ['All in One HP', 'Computador ALL-IN-ONE Lenovo', 'AIO Dell', 'PC todo en uno']) {
      expect(casillasVacias([{ id: 'a', categoria: 'CPU', nombre }, ...resto])).toEqual([]);
    }
    expect(casillasVacias([{ id: 'a', categoria: 'CPU', nombre: 'HP', modelo: 'EliteOne AIO' }])).toEqual(['teclado', 'mouse']);
    // Si además hay una torre, el monitor sí hace falta
    expect(casillasVacias([{ categoria: 'CPU', nombre: 'AIO' }, { categoria: 'CPU', nombre: 'CPU Dell' }, ...resto])).toEqual(['monitor']);
    expect(casillasVacias([{ categoria: 'CPU', nombre: 'CPU Xiaomi' }, ...resto])).toEqual(['monitor']);
  });
  it('marcada a mano, vale mientras siga ese computador', () => {
    const resto = [{ categoria: 'Periféricos', nombre: 'Teclado' }, { categoria: 'Periféricos', nombre: 'Mouse' }];
    const puesto = { nombre: 'Coor. Contable', noAplica: { monitor: 'pc1' } };
    const con = [{ id: 'pc1', categoria: 'CPU', nombre: 'HP 24', ultimoMantenimiento: { toDate: () => new Date() } }, ...resto];
    expect(resumenPuesto(puesto, con)).toMatchObject({ faltan: [], pendiente: false });
    expect(noAplicaCasilla('monitor', con, puesto)).toBe('manual');
    expect(resumenPuesto(puesto, [{ id: 'pc2', categoria: 'CPU', nombre: 'CPU Dell' }, ...resto]).faltan).toEqual(['monitor']);
  });
});

describe('equipos de trabajo', () => {
  it('sale de la carpeta de Drive del archivo importado', () => {
    expect(grupoDe({ hojaOriginal: '1. Hoja de Vida - Equipos de Optimización/EQUIPO # 1 - OPTIMIZACION.xlsx' })).toEqual({ nombre: 'Optimización', orden: 1 });
    expect(grupoDe({ hojaOriginal: '14. Hoja de Vida - Equipos Lideres Tráfico Operativo/EQUIPO #1.xlsx' })).toEqual({ nombre: 'Lideres Tráfico Operativo', orden: 14 });
    expect(grupoDe({ nombre: 'Operaciones - Compartidos' }).nombre).toBe('Compartidos');
    expect(grupoDe({ grupo: 'Diseño', grupoOrden: 5, hojaOriginal: '1. X/y.xlsx' })).toEqual({ nombre: 'Diseño', orden: 5 });
    expect(grupoDe({ nombre: 'Nuevo' }).nombre).toBe('Sin equipo de trabajo');
  });
  it('ordena área → equipo de trabajo (orden de carpetas) → puesto', () => {
    const out = agruparPuestos([
      { nombre: 'Diseño #10', area: 'Operaciones', grupo: 'Diseño', grupoOrden: 5 },
      { nombre: 'Diseño #2', area: 'Operaciones', grupo: 'Diseño', grupoOrden: 5 },
      { nombre: 'Optimización #1', area: 'Operaciones', grupo: 'Optimización', grupoOrden: 1 },
      { nombre: 'Coor. Contable', area: 'Administrativos', grupo: 'Administración', grupoOrden: 1 },
    ]);
    expect(out.map(a => a.area)).toEqual(['Operaciones', 'Administrativos']);
    expect(out[0].grupos.map(g => g.nombre)).toEqual(['Optimización', 'Diseño']);
    expect(out[0].grupos[1].puestos.map(p => p.nombre)).toEqual(['Diseño #2', 'Diseño #10']);
  });
});

describe('candidatosParaCasilla', () => {
  const items = [
    { id: '1', numeroInventario: 'BM-INV-0001', nombre: 'Monitor LG', categoria: 'Monitores', estado: 'Disponible' },
    { id: '2', numeroInventario: 'BM-INV-0002', nombre: 'Monitor Samsung', categoria: 'Monitores', estado: 'En Uso', puestoId: 'otro' },
    { id: '3', numeroInventario: 'BM-INV-0003', nombre: 'Teclado', categoria: 'Periféricos', estado: 'Disponible' },
    { id: '4', numeroInventario: 'BM-INV-0004', nombre: 'Monitor viejo', categoria: 'Monitores', estado: 'De Baja' },
    { id: '5', numeroInventario: 'BM-INV-0005', nombre: 'Monitor aquí', categoria: 'Monitores', estado: 'En Uso', puestoId: 'p1' },
  ];
  it('separa disponibles de los que están en uso y filtra por tipo', () => {
    const r = candidatosParaCasilla(items, { casilla: 'monitor', puestoId: 'p1' });
    expect(r.disponibles.map(i => i.id)).toEqual(['1']);
    expect(r.enUso.map(i => i.id)).toEqual(['2']);
  });
  it('busca y puede quitar el filtro por tipo', () => {
    expect(candidatosParaCasilla(items, { casilla: 'monitor', puestoId: 'p1', term: 'samsung' }).total).toBe(1);
    expect(candidatosParaCasilla(items, { casilla: 'monitor', puestoId: 'p1', todos: true }).disponibles.map(i => i.id)).toEqual(['1', '3']);
  });
});

describe('ubicacionEquipo', () => {
  const p1 = { id: 'p1', nombre: 'Optimización #1', area: 'Operaciones', hojaOriginal: '1. Hoja de Vida - Equipos de Optimización/EQUIPO #1.xlsx' };
  const mapa = new Map([[p1.id, p1]]);
  it('nombra por el puesto y agrupa por su equipo de trabajo', () => {
    const u = ubicacionEquipo({ puestoId: 'p1' }, mapa);
    expect(u.titulo).toBe('Optimización #1');
    expect(u.puesto).toBe(p1);
    expect(u.grupo).not.toBe('Sin puesto');
  });
  it('sin puesto: por el encargado, o en stock si es Betrmedia o vacío', () => {
    expect(ubicacionEquipo({ personaEncargada: 'Mary Paez' }, mapa)).toMatchObject({ titulo: 'Mary Paez', grupo: 'Sin puesto', puesto: null });
    expect(ubicacionEquipo({ personaEncargada: 'BETRMEDIA' }, mapa).titulo).toBe(EN_STOCK);
    expect(ubicacionEquipo({ puestoId: 'borrado' }, mapa).titulo).toBe(EN_STOCK);
  });
});

describe('recientesPrimero', () => {
  const t = (d) => ({ toDate: () => d, toMillis: () => d.getTime() });
  it('el mismo día manda la hora de registro, no la hora de la fecha', () => {
    const cambio = { id: 'cambio', fecha: t(new Date(2026, 10, 5, 15)), timestamp: t(new Date(2026, 10, 5, 15)) };
    const mant = { id: 'mant', fecha: t(new Date(2026, 10, 5, 12)), timestamp: t(new Date(2026, 10, 5, 16)) };
    const viejo = { id: 'viejo', fecha: t(new Date(2026, 10, 4, 12)), timestamp: t(new Date(2026, 10, 5, 17)) };
    expect([viejo, cambio, mant].sort(recientesPrimero).map(x => x.id)).toEqual(['mant', 'cambio', 'viejo']);
  });
});

describe('moverPersonas', () => {
  const ana = { nombre: 'Ana Ruiz', correo: 'ana@betrmedia.com' };
  const luis = { nombre: 'Luis Gómez', correo: 'luis@betrmedia.com' };
  it('la persona sale del origen y entra al destino, con sus correos', () => {
    const r = moverPersonas([ana, luis], [], [ana]);
    expect(r.origen).toEqual([luis]);
    expect(r.destino).toEqual([ana]);
    expect(r.correosOrigen).toEqual(['luis@betrmedia.com']);
    expect(r.correosDestino).toEqual(['ana@betrmedia.com']);
  });
  it('no duplica a quien ya estaba en el destino (por correo, sin importar mayúsculas)', () => {
    const r = moverPersonas([ana], [{ nombre: 'Ana R.', correo: 'ANA@betrmedia.com' }], [ana]);
    expect(r.destino).toHaveLength(1);
    expect(r.origen).toEqual([]);
  });
  it('sin correo se reconoce por el nombre; sin nada que mover, todo queda igual', () => {
    const turno = { nombre: 'Turno noche', correo: '' };
    expect(moverPersonas([turno, ana], [], [turno]).origen).toEqual([ana]);
    expect(moverPersonas([ana], [luis], []).destino).toEqual([luis]);
  });
  it('nombresPersonas junta los nombres (o el correo si no hay nombre)', () => {
    expect(nombresPersonas([ana, { nombre: '', correo: 'x@betrmedia.com' }])).toBe('Ana Ruiz, x@betrmedia.com');
    expect(nombresPersonas([])).toBe('');
  });
});

describe('archivadosRecientesPrimero', () => {
  const t = (ms) => ({ toMillis: () => ms });
  it('ordena por fecha de archivo, el último primero', () => {
    const out = archivadosRecientesPrimero([{ id: 'a', archivadoAt: t(1) }, { id: 'c' }, { id: 'b', archivadoAt: t(5) }]);
    expect(out.map(p => p.id)).toEqual(['b', 'a', 'c']);
  });
});

describe('casillas llenas sin equipo propio', () => {
  const cpu = eq('1', 'CPU');
  const mon = eq('2', 'Monitores');
  it('lo escrito en Observaciones cuenta como lleno', () => {
    const { porCasilla, notas } = componentesSinCodigo('Monitor: Samsung 24\nAudífonos: SN 24 - Smith\nCerca de la ventana');
    expect(porCasilla.monitor).toEqual(['Samsung 24']);
    expect(porCasilla.audifonos).toEqual(['SN 24 - Smith']);
    expect(notas).toBe('Cerca de la ventana');
    expect(casillasVacias([cpu], { observaciones: 'monitor: Samsung 24' })).not.toContain('monitor');
    expect(casillasVacias([cpu], {})).toContain('monitor');
  });
  it('un combo de teclado y mouse llena las dos casillas', () => {
    for (const nombre of ['Combo Logitech MK220', 'Teclado y mouse Logitech', 'Mouse + teclado inalámbrico']) {
      const combo = eq('3', 'Periféricos', { nombre, casilla: 'teclado' });
      expect(incluidoEn('mouse', [cpu, mon, combo])).toBe(combo);
      expect(casillasVacias([cpu, mon, combo], {})).toEqual([]);
    }
    expect(incluidoEn('mouse', [eq('4', 'Periféricos', { nombre: 'Teclado K120', casilla: 'teclado' })])).toBeNull();
    expect(incluidoEn('monitor', [mon])).toBeNull();
  });
  it('reconoce los todo en uno por su nombre, no los Tiny-in-One', () => {
    for (const nombre of ['iMac 24', 'HP ProOne 400', 'HP Pro One', 'Lenovo AllInOne', 'All-in-One HP', 'Dell AIO']) expect(esTodoEnUno({ nombre })).toBe(true);
    for (const nombre of ['Lenovo Tiny-in-One 24', 'Mac mini', 'Dell OptiPlex']) expect(esTodoEnUno({ nombre })).toBe(false);
  });
});

describe('estado de un equipo en un puesto', () => {
  it('en mantenimiento no se cuenta como falla', () => {
    expect(textoFalla(resumenPuesto({}, [eq('1', 'CPU', { estado: 'En Mantenimiento' })]))).toBe('1 en mantenimiento');
    expect(textoFalla(resumenPuesto({}, [eq('1', 'CPU', { estado: 'En Mantenimiento' }), eq('2', 'Monitores', { estado: 'Fuera de Servicio' })]))).toBe('1 con falla');
  });
  it('Disponible lo saca de un puesto en uso, no de uno archivado', () => {
    expect(saleAlQuedar('Disponible', { id: 'p1' })).toBe(true);
    expect(saleAlQuedar('Disponible', { id: 'p1', archivado: true })).toBe(false);
    expect(saleAlQuedar('En Mantenimiento', { id: 'p1' })).toBe(false);
    expect(saleAlQuedar('Disponible', null)).toBe(false);
  });
  it('encuentra otro puesto con el mismo nombre', () => {
    const ps = [{ id: 'a', nombre: 'Diseño #2' }];
    expect(mismoNombre(ps, ' diseno  #2 ').id).toBe('a');
    expect(mismoNombre(ps, 'Diseño #2', 'a')).toBeNull();
    expect(mismoNombre(ps, '')).toBeNull();
  });
});
