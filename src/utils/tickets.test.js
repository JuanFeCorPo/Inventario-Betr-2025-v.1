import { describe, it, expect } from 'vitest';
import { codigoTicket, tituloTicket, ordenarTickets, pendientesTI, haceCuanto, validarTicket, estaAbierto, quienAtiende, lineaParaColaborador, ordenarParaColaborador, firmaRespuesta, tituloPestana, tituloPestanaTI, avisoParaTI, novedadParaColaborador, personasParaTicket, reapertura, esMio, ticketRepetido, personasQueAtienden, sinQuienAtienda, meLoAsignaron, vuelveDeMantenimiento, estadoAlResolver } from './tickets';

const ts = (ms) => ({ toMillis: () => ms });

describe('tickets', () => {
  it('código corto con día, mes y sufijo', () => {
    expect(codigoTicket(new Date(2026, 10, 3), () => 0)).toBe('T-0311-000');
    expect(codigoTicket(new Date(2026, 0, 9), () => 0.5)).toMatch(/^T-0901-[0-9A-Z]{3}$/);
  });
  it('título según el tipo', () => {
    expect(tituloTicket({ categoria: 'equipo', equipoNombre: 'Mouse Logitech', equipoCodigo: 'BM-INV-0538' })).toBe('Mouse Logitech (BM-INV-0538)');
    expect(tituloTicket({ categoria: 'internet' })).toBe('Internet o red');
  });
  it('orden: abiertos primero, urgentes y luego los más antiguos; resueltos recientes primero', () => {
    const out = ordenarTickets([
      { id: 'r1', estado: 'resuelto', resueltoAt: ts(10) },
      { id: 'a', estado: 'recibido', urgencia: 'normal', creadoAt: ts(1) },
      { id: 'b', estado: 'en_proceso', urgencia: 'bloquea', creadoAt: ts(5) },
      { id: 'r2', estado: 'resuelto', resueltoAt: ts(20) },
      { id: 'c', estado: 'recibido', urgencia: 'normal', creadoAt: ts(0) },
    ]).map(t => t.id);
    expect(out).toEqual(['b', 'c', 'a', 'r2', 'r1']);
  });
  it('pendientes para T.I.: nuevos o con mensaje sin leer', () => {
    const out = pendientesTI([
      { id: 1, estado: 'recibido' },
      { id: 2, estado: 'en_proceso', vistoPorTI: false },
      { id: 3, estado: 'en_proceso', vistoPorTI: true },
      { id: 4, estado: 'resuelto', vistoPorTI: false },
    ]).map(t => t.id);
    expect(out).toEqual([1, 2]);
    expect(estaAbierto({ estado: 'resuelto' })).toBe(false);
  });
  it('tiempo relativo', () => {
    const ahora = 1_000_000_000_000;
    expect(haceCuanto(ts(ahora - 30_000), ahora)).toBe('ahora');
    expect(haceCuanto(ts(ahora - 5 * 60_000), ahora)).toBe('hace 5 min');
    expect(haceCuanto(ts(ahora - 3 * 3_600_000), ahora)).toBe('hace 3 h');
    expect(haceCuanto(ts(ahora - 26 * 3_600_000), ahora)).toBe('hace 1 día');
  });
  it('valida lo que escribe el colaborador', () => {
    expect(validarTicket({ categoria: 'equipo', descripcion: 'no prende' })).toEqual({ equipoId: 'Elige el equipo que falla.' });
    expect(validarTicket({ categoria: 'internet', descripcion: 'no' }).descripcion).toBeTruthy();
    expect(validarTicket({ categoria: 'software', descripcion: 'Photoshop se cierra solo' })).toEqual({});
  });
});

describe('vista del colaborador', () => {
  const ts = (n) => ({ toMillis: () => n });
  const ahora = 10_000_000_000;
  it('quién atiende: primer nombre o lo de antes de la @', () => {
    expect(quienAtiende({ tomadoPor: 'Juan Felipe Cortés' })).toBe('Juan');
    expect(quienAtiende({ tomadoPor: 'sistemas@betrmedia.com' })).toBe('sistemas');
    expect(quienAtiende({})).toBe('');
    // se tomó con el correo y luego respondió con su nombre
    expect(quienAtiende({ tomadoPor: 'juanfecortes@betrmedia.com', mensajes: [{ autor: 'ti', nombre: 'Juan Felipe Cortés' }] })).toBe('Juan');
    expect(quienAtiende({ tomadoPor: 'juanfecortes@betrmedia.com', mensajes: [{ autor: 'ti', nombre: 'juanfecortes@betrmedia.com' }] })).toBe('juanfecortes');
  });
  it('línea de estado humana', () => {
    expect(lineaParaColaborador({ estado: 'recibido', creadoAt: ts(ahora - 25 * 60_000) }, ahora)).toBe('T.I. lo revisará pronto · hace 25 min');
    expect(lineaParaColaborador({ estado: 'en_proceso', tomadoPor: 'Juan Felipe', actualizado: ts(ahora - 2 * 3_600_000) }, ahora)).toBe('Lo atiende Juan · hace 2 h');
    expect(lineaParaColaborador({ estado: 'resuelto', resueltoAt: ts(ahora - 2 * 86_400_000) }, ahora)).toBe('Resuelto hace 2 días');
  });
  it('respuestas nuevas primero, luego abiertos recientes, luego resueltos', () => {
    const out = ordenarParaColaborador([
      { id: 'res', estado: 'resuelto', actualizado: ts(9) },
      { id: 'viejo', estado: 'recibido', actualizado: ts(1) },
      { id: 'nuevo', estado: 'en_proceso', actualizado: ts(5) },
      { id: 'resp', estado: 'en_proceso', actualizado: ts(2), vistoPorColaborador: false },
    ]);
    expect(out.map(t => t.id)).toEqual(['resp', 'nuevo', 'viejo', 'res']);
  });
});

describe('avisos con la app abierta', () => {
  it('la firma cambia cuando T.I. vuelve a escribir o cambia el estado', () => {
    const t = { id: 'a', estado: 'en_proceso', mensajes: [{}] };
    expect(firmaRespuesta(t)).toBe(firmaRespuesta({ ...t }));
    expect(firmaRespuesta(t)).not.toBe(firmaRespuesta({ ...t, mensajes: [{}, {}] }));
    expect(firmaRespuesta(t)).not.toBe(firmaRespuesta({ ...t, estado: 'resuelto' }));
  });
  it('título de la pestaña con el número de respuestas', () => {
    expect(tituloPestana('BETR MEDIA TECH', 0)).toBe('BETR MEDIA TECH');
    expect(tituloPestana('BETR MEDIA TECH', 2)).toBe('(2) Novedades de T.I. · BETR MEDIA TECH');
  });
});

describe('avisos para T.I.', () => {
  const base = { id: 't', creadoPor: { nombre: 'Dayanna Guerrero', email: 'dayanna@betrmedia.com' }, categoria: 'internet', urgencia: 'normal', estado: 'recibido', mensajes: [] };
  it('título de la pestaña con los pendientes', () => {
    expect(tituloPestanaTI('BETR MEDIA TECH', 0)).toBe('BETR MEDIA TECH');
    expect(tituloPestanaTI('BETR MEDIA TECH', 3)).toBe('(3) BETR MEDIA TECH');
  });
  it('ticket nuevo: quién y qué; si no puede trabajar, urgente', () => {
    expect(avisoParaTI(base)).toEqual({ titulo: 'Nuevo ticket', cuerpo: 'Dayanna · Internet o red', urgente: false });
    expect(avisoParaTI({ ...base, urgencia: 'bloquea' })).toMatchObject({ titulo: 'Urgente: Dayanna no puede trabajar', urgente: true });
  });
  it('respuesta del colaborador: dice quién respondió y lo que escribió', () => {
    const t = { ...base, estado: 'en_proceso', mensajes: [{ autor: 'ti', texto: 'hola' }, { autor: 'colaborador', texto: '  ya   probé  reiniciar ' }] };
    expect(avisoParaTI(t)).toEqual({ titulo: 'Dayanna respondió', cuerpo: 'Internet o red: ya probé reiniciar', urgente: false });
  });
  it('sin nombre usa lo de antes de la @ del correo', () => {
    expect(avisoParaTI({ ...base, creadoPor: { nombre: '', email: 'carlos@betrmedia.com' } }).cuerpo).toBe('carlos · Internet o red');
  });
});

describe('novedades para el colaborador', () => {
  const t = { estado: 'en_proceso', tomadoPor: 'Andrea Prueba', actualizado: ts(100000), mensajes: [] };
  it('distingue tomar, responder, resolver y registrar', () => {
    expect(novedadParaColaborador(t).titulo).toBe('Andrea tomó tu ticket');
    expect(novedadParaColaborador({ ...t, mensajes: [{ autor: 'ti', fecha: ts(99990) }] }).titulo).toBe('T.I. te respondió');
    expect(novedadParaColaborador({ ...t, mensajes: [{ autor: 'ti', fecha: ts(20000) }] }).titulo).toBe('Andrea tomó tu ticket');
    expect(novedadParaColaborador({ ...t, estado: 'resuelto' }).titulo).toBe('T.I. resolvió tu ticket');
    expect(novedadParaColaborador({ ...t, estado: 'recibido', registradoPor: 'Andrea' }).titulo).toBe('T.I. registró un ticket a tu nombre');
  });
  it('T.I. ve que se reabrió', () => {
    expect(avisoParaTI({ creadoPor: { nombre: 'Camila Demo' }, categoria: 'otro', mensajes: [{ autor: 'colaborador', texto: 'Volvió a fallar', reapertura: true }] }).titulo).toBe('Camila reabrió su ticket');
  });
});

describe('ticket a nombre de otra persona', () => {
  it('junta las cuentas con las personas de los puestos, sin repetir', () => {
    const lista = personasParaTicket(
      [{ id: 'u1', email: 'Camila@betrmedia.com', nombre: '' }, { id: 'u2', email: 'x@betrmedia.com', active: false }],
      [{ id: 'p1', personas: [{ nombre: 'Camila Demo', correo: 'camila@betrmedia.com' }, { nombre: 'Beto', correo: '' }, { nombre: '', correo: '' }] }],
    );
    expect(lista.map(p => [p.nombre, p.uid, p.puestos.length])).toEqual([['Beto', null, 1], ['Camila Demo', 'u1', 1]]);
  });
  it('pide elegir a la persona', () => {
    expect(validarTicket({ categoria: 'otro', descripcion: 'algo pasa', deOtro: true })).toEqual({ persona: 'Elige quién lo pide.' });
  });
});

describe('puesto y reapertura', () => {
  it('con más de un puesto hay que elegir en cuál, salvo si ya eligió un equipo', () => {
    const d = { descripcion: 'No carga nada', faltaPuesto: true };
    expect(validarTicket({ ...d, categoria: 'internet' }).puesto).toBeTruthy();
    expect(validarTicket({ ...d, categoria: 'equipo', equipoId: 'e1' }).puesto).toBeUndefined();
    expect(validarTicket({ ...d, categoria: 'internet', faltaPuesto: false })).toEqual({});
  });
  it('reapertura: solo si estuvo resuelto y sigue abierto', () => {
    const f = ts(5);
    expect(reapertura({ estado: 'recibido' })).toBeNull();
    expect(reapertura({ estado: 'resuelto', resueltoAt: ts(1) })).toBeNull();
    expect(reapertura({ estado: 'recibido', resueltoAt: ts(1), mensajes: [{ reapertura: true, fecha: f }] })).toEqual({ cuando: f });
    expect(reapertura({ estado: 'en_proceso', resueltoAt: ts(1) })).toEqual({ cuando: null });
  });
});

describe('reasignar, míos y repetidos', () => {
  it('esMio compara con el nombre o, si no tiene, con el correo', () => {
    expect(esMio({ tomadoPor: 'Ana' }, { nombre: 'Ana', email: 'a@x' })).toBe(true);
    expect(esMio({ tomadoPor: 'a@x' }, { nombre: '', email: 'a@x' })).toBe(true);
    expect(esMio({}, { nombre: 'Ana' })).toBe(false);
  });
  it('ticketRepetido: solo abiertos y del mismo equipo', () => {
    const t = [{ id: '1', estado: 'resuelto', equipoId: 'e' }, { id: '2', estado: 'recibido', equipoId: 'e' }, { id: '3', estado: 'recibido', equipoId: null }];
    expect(ticketRepetido(t, 'e').id).toBe('2');
    expect(ticketRepetido(t, '')).toBe(null);
  });
  it('personasQueAtienden: administradores activos, sin quien ya lo lleva', () => {
    const u = [{ id: '1', role: 'Administrador', nombre: 'Zoe', email: 'z@x' }, { id: '2', role: 'Administrador', email: 'b@x' }, { id: '3', role: 'Administrador', nombre: 'Ana', active: false }, { id: '4', role: 'Lector', nombre: 'Leo' }];
    expect(personasQueAtienden(u, { tomadoPor: 'Zoe' })).toEqual([{ uid: '2', nombre: 'b@x', etiqueta: 'b@x' }]);
    expect(personasQueAtienden(u, { tomadoPor: 'Zoe antes', tomadoPorUid: '1' }).map(p => p.uid)).toEqual(['2']);
    const iguales = [{ id: '1', role: 'Administrador', nombre: 'Ana', email: 'a@x' }, { id: '2', role: 'Administrador', nombre: 'Ana', email: 'a2@x' }];
    expect(personasQueAtienden(iguales, {}).map(p => p.etiqueta)).toEqual(['Ana (a@x)', 'Ana (a2@x)'].sort((a, b) => a.localeCompare(b, 'es')));
  });
  it('un ticket es de una cuenta: cambiar de nombre no lo pierde y un tocayo no lo ve', () => {
    const t = { estado: 'en_proceso', tomadoPor: 'Ana', tomadoPorUid: '1' };
    expect(esMio(t, { uid: '1', nombre: 'Ana María' })).toBe(true);
    expect(esMio(t, { uid: '2', nombre: 'Ana' })).toBe(false);
  });
  it('lo que me asignan pide atención solo a mí, hasta que lo abro', () => {
    const t = { estado: 'en_proceso', vistoPorTI: true, asignadoSinVer: '1', creadoPor: { nombre: 'Camila Demo' }, categoria: 'otro' };
    expect(meLoAsignaron(t, '1')).toBe(true);
    expect(pendientesTI([t], '1')).toHaveLength(1);
    expect(pendientesTI([t], '2')).toHaveLength(0);
    expect(pendientesTI([t])).toHaveLength(0);
    expect(avisoParaTI(t, '1').titulo).toBe('Te asignaron un ticket');
    expect(pendientesTI([{ ...t, asignadoSinVer: null }], '1')).toHaveLength(0);
  });
  it('resolver respeta lo último que se hizo con el equipo', () => {
    const t = { puestoId: 'p1', equipoEnMantenimiento: true };
    expect(vuelveDeMantenimiento(t, { estado: 'En Mantenimiento' })).toBe(true);
    expect(vuelveDeMantenimiento(t, { estado: 'De Baja' })).toBe(false);
    expect(vuelveDeMantenimiento(t, null)).toBe(false);
    expect(estadoAlResolver(t, { puestoId: 'p1', personaEncargada: 'Optimización #1' })).toBe('En Uso');
    expect(estadoAlResolver(t, { personaEncargada: 'Betrmedia' })).toBe('Disponible');
    expect(estadoAlResolver({}, { personaEncargada: 'Ana' })).toBe('En Uso');
  });
  it('quienAtiende no muestra a quien lo llevaba antes de pasarlo', () => {
    const t = { tomadoPor: 'nuevo@x.com', mensajes: [{ autor: 'ti', nombre: 'Ana Ruiz' }, { autor: 'ti', nombre: 'Ana Ruiz', reasignado: true }] };
    expect(quienAtiende(t)).toBe('nuevo');
  });
});

describe('tickets que se quedaron sin quien los atienda', () => {
  const ana = { id: 'a', role: 'Administrador', nombre: 'Ana', active: true };
  const t = { estado: 'en_proceso', tomadoPor: 'Ana', tomadoPorUid: 'a', vistoPorTI: true };
  it('si perdió el acceso, el rol o la cuenta', () => {
    expect(sinQuienAtienda(t, [ana])).toBe(false);
    expect(sinQuienAtienda(t, [{ ...ana, active: false }])).toBe(true);
    expect(sinQuienAtienda(t, [{ ...ana, role: 'Lector' }])).toBe(true);
    expect(sinQuienAtienda({ ...t, tomadoPorUid: undefined }, [ana])).toBe(false);
  });
  it('no se dice nada sin leer las cuentas, ni de un ticket resuelto', () => {
    expect(sinQuienAtienda(t, null)).toBe(false);
    expect(sinQuienAtienda(t, [])).toBe(false);
    expect(sinQuienAtienda({ ...t, estado: 'resuelto' }, [{ ...ana, active: false }])).toBe(false);
  });
  it('pide atención a todo T.I.', () => {
    expect(pendientesTI([t], 'b', [ana])).toHaveLength(0);
    expect(pendientesTI([t], 'b', [{ ...ana, active: false }])).toHaveLength(1);
    expect(avisoParaTI(t, 'b', [{ ...ana, active: false }]).titulo).toBe('Un ticket quedó sin quien lo atienda');
  });
});
