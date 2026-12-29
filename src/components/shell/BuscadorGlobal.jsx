// ─────────────────────────────────────────────
//  Buscador de toda la app ("/" o Ctrl+K): tickets, puestos (también
//  por persona) y equipos en una sola caja. Flechas para moverse, Enter abre.
// ─────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, MessageSquareWarning, Monitor, Package, X } from 'lucide-react';
import { Button, StatusDot } from '../ui';
import { usePresence, useEscape, useScrollLock, candidatosDeFoco, devolverFoco } from '../../hooks/usePopover';
import { asegurarPaso } from '../../hooks/useNavegacion';
import { buscarTodo } from '../../utils/buscar';

const ICONO = { ticket: MessageSquareWarning, puesto: Monitor, equipo: Package };

const Panel = ({ datos, cargando, onElegir, onClose, onVerEquipos }) => {
  const [term, setTerm] = useState('');
  const [activo, setActivo] = useState(0);
  const listaRef = useRef(null);
  const entradaRef = useRef(null);
  const grupos = useMemo(() => buscarTodo(term, datos), [term, datos]);
  const planos = useMemo(() => grupos.flatMap(g => g.resultados.map(r => ({ ...r, tipo: g.tipo }))), [grupos]);
  const indice = Math.min(activo, Math.max(planos.length - 1, 0));

  useEffect(() => { listaRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [indice, grupos]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (planos.length) setActivo((indice + (e.key === 'ArrowDown' ? 1 : -1) + planos.length) % planos.length);
    } else if (e.key === 'Enter' && planos[indice]) { e.preventDefault(); onElegir(planos[indice]); }
  };

  let n = -1;
  return (
    <>
      <div className="relative border-b border-brand-border">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
        <input ref={entradaRef} autoFocus value={term} onChange={e => { setTerm(e.target.value); setActivo(0); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded={planos.length > 0} aria-controls="buscador-lista" aria-autocomplete="list"
          aria-activedescendant={planos.length ? `buscador-${indice}` : undefined}
          aria-label="Buscar equipo, puesto, persona o ticket" placeholder="Equipo, persona o ticket" autoComplete="off"
          className="w-full h-14 pl-11 pr-14 text-base text-brand-ink placeholder-brand-gray bg-transparent rounded-t-2xl focus:outline-none" />
        <button type="button" onClick={onClose} aria-label="Cerrar buscador"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center rounded-lg text-brand-gray hover:text-brand-ink">
          <X size={18} />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">{term.trim() ? `${planos.length} resultados` : ''}</p>
      <div ref={listaRef} id="buscador-lista" role="listbox" aria-label="Resultados" className="overflow-y-auto min-h-0">
        {grupos.map(g => {
          const Icon = ICONO[g.tipo];
          return (
            <div key={g.tipo} role="group" aria-label={g.titulo} className="py-1.5">
              <div className="flex items-center justify-between px-4 pt-1.5 pb-1 text-xs text-brand-gray">
                <span className="font-semibold text-brand-slate">{g.titulo}</span>
                {g.total > g.resultados.length && (g.tipo === 'equipo'
                  ? <button type="button" onClick={() => onVerEquipos(term)} className="py-1 min-h-11 raton:min-h-0 font-medium text-brand-ember hover:underline underline-offset-2">Ver los {g.total} en el inventario</button>
                  : <span className="tabular-nums">{g.resultados.length} de {g.total}</span>)}
              </div>
              {g.resultados.map(r => {
                n += 1;
                const i = n;
                const sel = i === indice;
                return (
                  <div key={r.id} id={`buscador-${i}`} role="option" aria-selected={sel} onMouseMove={() => setActivo(i)} onClick={() => onElegir({ ...r, tipo: g.tipo })}
                    className={`flex items-center gap-3 mx-1.5 px-2.5 min-h-[48px] py-1.5 rounded-lg cursor-pointer ${sel ? 'bg-brand-bg' : ''}`}>
                    <Icon size={16} className="text-brand-slate flex-shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-brand-ink leading-snug line-clamp-2 break-words">{r.titulo}</span>
                      <span className="block text-xs text-brand-gray truncate">{r.detalle || 'Sin asignar'}{r.archivado ? ' · Archivado' : r.resuelto ? ' · Resuelto' : ''}</span>
                    </span>
                    <span className="flex flex-col items-end gap-0.5 flex-shrink-0">
                      {r.codigo && <span className="font-mono text-xs text-brand-slate">{r.codigo}</span>}
                      {r.estado && <StatusDot status={r.estado} />}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
        {planos.length === 0 && (
          <div className="px-4 py-8 text-sm text-brand-gray text-center">
            <p className="break-words">{cargando ? 'Cargando el inventario…' : term.trim() ? `Nada coincide con «${term.trim()}». Prueba con menos palabras o con el Nº del sticker.` : 'Escribe un nombre, un Nº de inventario, un serial o una persona.'}</p>
            {!cargando && term.trim() && (
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => { setTerm(''); entradaRef.current?.focus(); }}>Borrar búsqueda</Button>
            )}
          </div>
        )}
      </div>
    </>
  );
};

const BuscadorGlobal = ({ isOpen, onClose, datos, cargando, onElegir, onVerEquipos }) => {
  const visible = usePresence(isOpen, 150);
  const abierto = useRef(false);
  const origen = useRef([]);
  if (isOpen && !abierto.current) origen.current = candidatosDeFoco(document.activeElement);
  abierto.current = isOpen;
  useEscape(isOpen, onClose);
  useScrollLock(isOpen);
  useEffect(() => {
    if (!isOpen) return undefined;
    asegurarPaso();
    const candidatos = origen.current;
    return () => devolverFoco(candidatos);
  }, [isOpen]);

  // Tab se queda dentro del buscador
  const trapTab = (e) => {
    if (e.key !== 'Tab') return;
    const nodos = [...e.currentTarget.querySelectorAll('input, button')];
    const i = nodos.indexOf(document.activeElement);
    e.preventDefault();
    nodos[(i + (e.shiftKey ? -1 : 1) + nodos.length) % nodos.length].focus();
  };

  if (!visible) return null;
  return (
    <div data-state={isOpen ? 'open' : 'closed'} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
      className="modal-overlay fixed inset-0 z-50 bg-brand-ink/50 flex justify-center items-start p-3 pt-4 sm:pt-[12vh]">
      <div role="dialog" aria-modal="true" aria-label="Buscar" onKeyDown={trapTab}
        className="modal-panel w-full max-w-xl max-h-[70vh] flex flex-col bg-white rounded-2xl shadow-2xl">
        <Panel datos={datos} cargando={cargando} onElegir={onElegir} onClose={onClose} onVerEquipos={onVerEquipos} />
      </div>
    </div>
  );
};

export default BuscadorGlobal;
