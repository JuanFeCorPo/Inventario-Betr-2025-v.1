// Completar hojas de vida: lo que se registró desde la ficha de un equipo antes de que quedara
// también en la hoja de su puesto. Muestra la lista y solo pasa lo que quede marcado.

import { useState, useMemo, useEffect, useRef } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Modal, Button, BotonCancelar, FormActions, Spinner } from '../ui';
import useAsyncAction from '../../hooks/useAsyncAction';
import { formatFecha } from '../../utils/format';
import { TIPOS_EVENTO, etiquetaEquipo } from '../../utils/puestos';

const clave = (f) => `${f.equipo.id}/${f.registro.id}`;
const dia = (h) => formatFecha((h.fecha ?? h.timestamp)?.toDate?.());
const ms = (h) => (h.fecha ?? h.timestamp)?.toMillis?.() ?? 0;

// `onBuscar()`: los que faltan, [{ registro, equipo, puesto }]. `onConfirm(lista)`: pasarlos.
const CompletarHojasModal = ({ isOpen, onClose, onBuscar, onConfirm }) => {
  const [lista, setLista] = useState(null); // null mientras busca
  const [fallo, setFallo] = useState(false);
  const [quitados, setQuitados] = useState(new Set());
  const { busy, error, run, reset } = useAsyncAction();
  const intento = useRef(0);

  const buscar = async () => {
    const n = ++intento.current;
    setLista(null); setFallo(false); setQuitados(new Set());
    try { const r = await onBuscar(); if (n === intento.current) setLista(r); }
    catch (e) { console.error(e); if (n === intento.current) setFallo(true); }
  };
  useEffect(() => {
    if (isOpen) { reset(); buscar(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [isOpen]);

  const grupos = useMemo(() => {
    const m = new Map();
    for (const f of lista ?? []) (m.get(f.puesto.id) ?? m.set(f.puesto.id, { puesto: f.puesto, filas: [] }).get(f.puesto.id)).filas.push(f);
    m.forEach(g => g.filas.sort((a, b) => ms(b.registro) - ms(a.registro)));
    return [...m.values()].sort((a, b) => a.puesto.nombre.localeCompare(b.puesto.nombre, 'es', { numeric: true }));
  }, [lista]);
  const alternar = (k) => setQuitados(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const elegidos = (lista ?? []).filter(f => !quitados.has(clave(f)));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (elegidos.length) run(() => onConfirm(elegidos), 'No se pudieron pasar los registros. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} title="Completar hojas de vida">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {fallo ? (
          <div role="alert" className="py-6 text-center space-y-3">
            <p className="text-sm text-brand-slate">No se pudo revisar el historial. Revisa tu conexión.</p>
            <Button variant="secondary" size="sm" type="button" onClick={buscar}>Volver a revisar</Button>
          </div>
        ) : !lista ? (
          <p role="status" className="flex items-center justify-center gap-3 py-10 text-sm text-brand-slate"><Spinner size="sm" /> Revisando el historial de los equipos…</p>
        ) : lista.length === 0 ? (
          <p className="flex items-start gap-2.5 text-sm text-brand-ink">
            <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" aria-hidden="true" />
            Las hojas están completas: todo lo registrado en los equipos está también en la hoja de su puesto.
          </p>
        ) : (<>
          <p className="text-sm text-brand-slate">
            Se registraron en la ficha del equipo y no están en la hoja de vida del puesto donde estaba ese día. Al pasarlos salen también en su Excel y PDF.
          </p>
          <div className="border border-brand-border rounded-xl overflow-clip max-h-[50vh] overflow-y-auto">
            {grupos.map(({ puesto, filas }) => (
              <section key={puesto.id} aria-label={puesto.nombre}>
                <h3 className="sticky top-0 px-3 py-2 bg-brand-bg text-sm font-semibold text-brand-ink border-b border-brand-border break-words">
                  {puesto.nombre}{puesto.archivado && <span className="font-normal text-brand-gray"> (archivado)</span>}
                </h3>
                <ul className="divide-y divide-brand-border border-b border-brand-border">
                  {filas.map(f => (
                    <li key={clave(f)}>
                      <label className="flex items-start gap-3 px-3 py-2.5 min-h-11 cursor-pointer hover:bg-brand-bg/60 transition-colors">
                        <input type="checkbox" checked={!quitados.has(clave(f))} onChange={() => alternar(clave(f))} disabled={busy} className="mt-0.5 w-4 h-4 rounded border-brand-border flex-shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-brand-ink break-words">{f.registro.descripcion}</span>
                          <span className="block text-xs text-brand-gray break-words">{TIPOS_EVENTO[f.registro.tipo].label} · {dia(f.registro)} · {etiquetaEquipo(f.equipo)}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>)}
        <FormActions error={error}>
          <BotonCancelar disabled={busy}>{lista && !lista.length ? 'Cerrar' : 'Cancelar'}</BotonCancelar>
          {lista?.length > 0 && (
            <Button type="submit" disabled={busy || !elegidos.length} className="flex items-center gap-2">
              {busy && <Spinner size="sm" tone="dark" />}
              {busy ? 'Pasando…' : elegidos.length ? `Pasar ${elegidos.length} a ${elegidos.length === 1 ? 'su hoja' : 'sus hojas'}` : 'Elige alguno'}
            </Button>
          )}
        </FormActions>
      </form>
    </Modal>
  );
};

export default CompletarHojasModal;
