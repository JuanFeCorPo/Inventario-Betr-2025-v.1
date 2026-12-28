import { describe, it, expect } from 'vitest';
import { aRuta, deRuta, tituloDe } from './rutas';

describe('rutas', () => {
  it('ida y vuelta de cada sección', () => {
    const casos = [
      ['dashboard', {}, '#/'], ['solicitudes', { ticketId: 'a1' }, '#/tickets/a1'], ['puestos', {}, '#/puestos'],
      ['puestos', { puestoId: 'p/1' }, '#/puestos/p%2F1'], ['maintenance', { ver: 'urgencia' }, '#/mantenimientos?ver=urgencia'],
      ['users', {}, '#/usuarios'], ['dashboard', { equipoId: 'e1' }, '#/equipo/e1'],
      ['dashboard', { filtro: { categoria: 'Cámaras', estado: 'En Uso' } }, '#/inventario?categoria=C%C3%A1maras&estado=En+Uso'],
    ];
    for (const [screen, params, hash] of casos) {
      expect(aRuta(screen, params)).toBe(hash);
      expect(deRuta(hash)).toEqual({ screen, params });
    }
  });
  it('la lista completa y una búsqueda también tienen dirección', () => {
    expect(aRuta('dashboard', { filtro: { categoria: 'Todos', estado: 'Detenidos' } })).toBe('#/inventario?estado=Detenidos&lista=1');
    expect(deRuta('#/inventario?q=hp+240').params.filtro).toEqual({ termino: 'hp 240' });
    expect(aRuta('dashboard', { filtro: { categoria: 'Todos', estado: 'Activos', lista: false } })).toBe('#/inventario?lista=1');
    expect(aRuta('dashboard', { filtro: { estado: 'Activos' } })).toBe('#/');
  });
  it('una dirección desconocida o rota lleva a Inicio', () => {
    for (const h of ['', '#', '#/', '#/nada', '#contenido', '#/%E0%A4%A']) expect(deRuta(h)).toEqual({ screen: 'dashboard', params: {} });
  });
  it('título de la pestaña', () => {
    expect(tituloDe('puestos', 'BETR')).toBe('Puestos · BETR');
    expect(tituloDe('dashboard', 'BETR')).toBe('BETR');
  });
});
