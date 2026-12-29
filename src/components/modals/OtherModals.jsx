import { useState, useEffect, useRef } from 'react';
import { Archive, AlertTriangle } from 'lucide-react';
import { Modal, Button, BotonCancelar, StatusBadge, Spinner, Field, FormActions } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import HistoryTimeline from '../HistoryTimeline';
import useAsyncAction from '../../hooks/useAsyncAction';
import { hoyLocal } from '../../utils/format';
import { ESTADOS } from '../../config/constants';
import { saleAlQuedar } from '../../utils/puestos';

const codigos = (tickets) => `${tickets.length === 1 ? 'un ticket abierto' : `${tickets.length} tickets abiertos`} (${tickets.map(t => t.codigo).join(', ')})`;

// Los formularios de este archivo siguen una sola anatomía: <form> (Enter envía),
// campos con etiqueta, validación propia con mensaje junto al campo, acción
// bloqueada mientras trabaja y el error de la acción visible dentro del modal.

export const DeactivateModal = ({ isOpen, onClose, onDeactivate, item, puesto = null, tickets = [] }) => {
  const [reason, setReason] = useState('');
  const [fecha, setFecha]   = useState('');
  const [errors, setErrors] = useState({});
  const { busy, error, run, reset } = useAsyncAction();

  // Se conserva al cerrar, para que la salida animada tenga contenido
  const ultimo = useRef({});
  if (isOpen && item) ultimo.current = { item, puesto, tickets };
  const ver = ultimo.current;

  useEffect(() => {
    if (isOpen) { setReason(''); setFecha(hoyLocal()); setErrors({}); reset(); }
  }, [isOpen, reset]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = {};
    if (!reason.trim()) next.reason = 'Escribe el motivo de la baja.';
    if (!fecha) next.fecha = 'Elige la fecha de la baja.';
    else if (fecha > hoyLocal()) next.fecha = 'La fecha no puede ser futura.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    run(() => onDeactivate(reason.trim(), fecha), 'No se pudo dar de baja el equipo. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!reason.trim()} title="Dar de baja equipo" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="rounded-xl border border-brand-border bg-brand-bg/60 px-3.5 py-3">
          <p className="text-sm font-semibold text-brand-ink break-words">{ver.item?.nombre}</p>
          <p className="text-xs text-brand-slate font-mono">{ver.item?.numeroInventario}</p>
          {ver.puesto && <p className="text-xs text-brand-slate mt-1.5">Sale de <b className="font-semibold text-brand-ink">{ver.puesto.nombre}</b> y queda anotado en su hoja de vida.</p>}
          {ver.tickets?.length > 0 && <p className="text-xs text-amber-900 mt-1.5">Tiene {codigos(ver.tickets)}. Sigue{ver.tickets.length === 1 ? '' : 'n'} en Tickets hasta que lo{ver.tickets.length === 1 ? '' : 's'} resuelvas.</p>}
        </div>
        <Field label="Motivo de la baja" required error={errors.reason}>
          <textarea value={reason} onChange={e => { setReason(e.target.value); setErrors(p => ({ ...p, reason: '' })); }}
            placeholder="Ej: pantalla rota, equipo obsoleto…" autoFocus aria-required="true"
            aria-invalid={!!errors.reason} className={`${fieldClass} h-28 resize-none`} />
        </Field>
        <Field label="Fecha de la baja" required error={errors.fecha}>
          <input type="date" value={fecha} max={hoyLocal()} onChange={e => { setFecha(e.target.value); setErrors(p => ({ ...p, fecha: '' })); }}
            aria-required="true" aria-invalid={!!errors.fecha} className={fieldClass} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="warning" type="submit" disabled={busy} className="flex items-center gap-2">
            {busy && <Spinner size="sm" tone="dark" />}
            {busy ? 'Guardando…' : 'Confirmar baja'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

// Aviso de duplicidad al guardar. No bloquea: informa cuál es el equipo con
// el que choca (con su Nº de inventario y estado) para poder corregirlo, y
// deja seguir si el duplicado es intencional.
export const DuplicateWarningModal = ({ isOpen, onClose, onConfirm, conflicts = [] }) => {
  const hayDeBaja = conflicts.some(c => c.item?.estado === 'De Baja');

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Este equipo está duplicado" size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <p className="text-brand-slate text-sm">
            Los siguientes datos ya están registrados en {conflicts.length === 1 ? 'otro equipo' : 'otros equipos'}:
          </p>
        </div>

        <div className="space-y-2">
          {conflicts.map(({ field, label, value, item }) => (
            <div key={field} className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <p className="text-xs text-amber-800">
                Mismo {label}: <span className="font-mono font-semibold">{value}</span>
              </p>
              <div className="flex items-center gap-2 flex-wrap mt-2">
                <span className="font-semibold text-brand-ink text-sm">{item.nombre}</span>
                <StatusBadge status={item.estado} />
              </div>
              <p className="text-xs text-brand-gray mt-1 font-mono">Nº {item.numeroInventario || '—'}</p>
            </div>
          ))}
        </div>

        {hayDeBaja && (
          <div className="bg-brand-bg border border-brand-border rounded-xl p-3 flex items-start gap-2.5">
            <Archive size={15} className="text-brand-gray flex-shrink-0 mt-0.5" />
            <p className="text-xs text-brand-slate">
              Ese equipo está <span className="font-semibold text-brand-ink">dado de baja</span>, por eso no
              sale con el estado en “Activos”. Búscalo arriba, en el buscador de toda la app.
            </p>
          </div>
        )}

        <FormActions>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="warning" onClick={onConfirm}>Guardar de todos modos</Button>
        </FormActions>
      </div>
    </Modal>
  );
};

export const HistoryModal = ({ isOpen, onClose, item }) => (
  <Modal isOpen={isOpen} onClose={onClose} title={`Historial — ${item?.nombre ?? ''}`} size="md">
    <div className="max-h-[60vh] overflow-y-auto pr-1">
      <HistoryTimeline history={item?.history} />
    </div>
  </Modal>
);

export const DeleteConfirmModal = ({ isOpen, onClose, onConfirm, itemName, puesto = null, tickets = [] }) => {
  const [confirmText, setConfirmText] = useState('');
  const { busy, error, run, reset } = useAsyncAction();

  useEffect(() => { if (isOpen) { setConfirmText(''); reset(); } }, [isOpen, reset]);
  const matches = confirmText.trim().toLowerCase() === (itemName ?? '').trim().toLowerCase();

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!matches) return;
    run(() => onConfirm(), 'No se pudo eliminar el equipo. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} title="Eliminar equipo" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-brand-slate text-sm">
          El equipo sale del inventario. Tendrás unos segundos para deshacerlo.
        </p>
        {(puesto || tickets.length > 0) && (
          <ul className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl py-3 pr-3.5 pl-8 space-y-1 list-disc">
            {puesto && <li>Está en <b className="font-semibold">{puesto.nombre}</b> y desaparece de su hoja de vida. Si se dañó, usa <b className="font-semibold">Dar de baja</b>: ahí queda anotado.</li>}
            {tickets.length > 0 && <li>Tiene {codigos(tickets)}. Se {tickets.length === 1 ? 'podrá' : 'podrán'} resolver igual.</li>}
          </ul>
        )}
        <Field label={`Escribe «${itemName ?? ''}» para confirmar`}>
          <input value={confirmText} onChange={e => setConfirmText(e.target.value)}
            placeholder="Nombre del equipo" autoFocus autoComplete="off" className={fieldClass} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="danger" type="submit" disabled={!matches || busy} className="flex items-center gap-2">
            {busy && <Spinner size="sm" tone="light" />}
            {busy ? 'Eliminando…' : 'Sí, eliminar'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Cambiar el estado de varios equipos a la vez ──
// `lista`: [{ item, puesto }]. Con "De Baja" pide motivo y fecha, y los saca de sus puestos.
export const CambiarEstadoModal = ({ isOpen, onClose, lista = [], tickets = [], onConfirm }) => {
  const [estado, setEstado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [fecha, setFecha] = useState('');
  const [errors, setErrors] = useState({});
  const { busy, error, run, reset } = useAsyncAction();
  useEffect(() => { if (isOpen) { setEstado(''); setMotivo(''); setFecha(hoyLocal()); setErrors({}); reset(); } }, [isOpen, reset]);

  const baja = estado === 'De Baja';
  const cambian = estado ? lista.filter(x => x.item.estado !== estado) : lista;
  const enPuesto = cambian.filter(x => x.puesto);
  const salen = baja ? enPuesto : enPuesto.filter(x => saleAlQuedar(estado, x.puesto));
  const siguen = enPuesto.length - salen.length;
  const conTicket = baja ? tickets.filter(t => cambian.some(x => x.item.id === t.equipoId)) : [];
  const iguales = lista.length - cambian.length;
  const n = cambian.length;

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = {};
    if (!estado) next.estado = 'Elige el estado.';
    if (baja && !motivo.trim()) next.motivo = 'Escribe el motivo de la baja.';
    if (baja && !fecha) next.fecha = 'Elige la fecha de la baja.';
    else if (baja && fecha > hoyLocal()) next.fecha = 'La fecha no puede ser futura.';
    setErrors(next);
    if (Object.keys(next).length || n === 0) return;
    run(() => onConfirm({ estado, motivo: motivo.trim(), fecha }), 'No se pudo cambiar el estado. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title={`Cambiar el estado de ${lista.length} equipo${lista.length === 1 ? '' : 's'}`} size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <ul aria-label="Equipos elegidos" className="max-h-36 overflow-y-auto rounded-xl border border-brand-border bg-brand-bg/60 divide-y divide-brand-border">
          {lista.map(({ item }) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3 px-3.5 py-2">
              <span className="text-sm font-medium text-brand-ink line-clamp-2 break-words min-w-0">{item.nombre}</span>
              <span className="text-xs font-mono text-brand-slate whitespace-nowrap">{item.numeroInventario}</span>
            </li>
          ))}
        </ul>
        <Field label="Pasan a" required error={errors.estado}>
          <select value={estado} onChange={e => { setEstado(e.target.value); setErrors({}); }} autoFocus aria-required="true" aria-invalid={!!errors.estado} className={fieldClass}>
            <option value="" disabled>Elige el estado</option>
            {[...ESTADOS, 'De Baja'].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        {estado && (iguales > 0 || enPuesto.length > 0 || conTicket.length > 0) && (
          <p className="text-xs text-brand-slate bg-brand-bg rounded-lg px-3 py-2">
            {iguales > 0 && <>{iguales === lista.length ? 'Todos ya están' : `${iguales} ya ${iguales === 1 ? 'está' : 'están'}`} en ese estado. </>}
            {salen.length > 0 && <><b className="font-semibold text-brand-ink">{salen.length} {salen.length === 1 ? 'sale' : 'salen'} de su puesto</b> y queda anotado en la hoja de vida. </>}
            {siguen > 0 && <>{siguen} {siguen === 1 ? 'está en un puesto y sigue' : 'están en un puesto y siguen'} ahí. </>}
            {conTicket.length > 0 && <>Hay {codigos(conTicket)} sobre {n === 1 ? 'este equipo' : 'estos equipos'}: {conTicket.length === 1 ? 'sigue' : 'siguen'} en Tickets.</>}
          </p>
        )}
        {baja && (
          <Field label="Fecha de la baja" required error={errors.fecha}>
            <input type="date" value={fecha} max={hoyLocal()} onChange={e => { setFecha(e.target.value); setErrors(p => ({ ...p, fecha: '' })); }}
              aria-required="true" aria-invalid={!!errors.fecha} className={fieldClass} />
          </Field>
        )}
        <Field label={baja ? 'Motivo de la baja' : 'Motivo (opcional)'} required={baja} error={errors.motivo}>
          <textarea value={motivo} onChange={e => { setMotivo(e.target.value); setErrors(p => ({ ...p, motivo: '' })); }} aria-invalid={!!errors.motivo}
            placeholder={baja ? 'Ej: equipos obsoletos…' : 'Ej: vuelven de reparación'} className={`${fieldClass} h-20 resize-none`} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="primary" type="submit" disabled={busy || (!!estado && n === 0)} className="flex items-center gap-2">
            {busy && <Spinner size="sm" tone="dark" />}
            {busy ? 'Guardando…' : baja ? `Dar de baja ${n}` : salen.length ? `Cambiar ${n} y retirar` : estado ? `Cambiar ${n}` : 'Cambiar estado'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};
