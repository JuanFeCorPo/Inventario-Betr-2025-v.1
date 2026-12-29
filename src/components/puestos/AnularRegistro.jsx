// Anular un mantenimiento o una novedad mal registrada: no se borra, queda tachada en el
// historial con quién y por qué, y deja de contar en el cronograma y en los formatos.
import { useEffect, useRef, useState } from 'react';
import { Modal, Button, BotonCancelar, Field, FormActions, Spinner } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { formatFecha } from '../../utils/format';
import { textoAnulado } from '../../utils/historial';
import { TIPOS_EVENTO } from '../../utils/puestos';

export const BotonAnular = ({ registro, onClick }) => (
  <button type="button" onClick={() => onClick(registro)}
    aria-label={`Anular ${(TIPOS_EVENTO[registro.tipo]?.label ?? 'registro').toLowerCase()} del ${formatFecha(registro.fecha?.toDate?.())}`}
    className="inline-flex items-center min-h-11 raton:min-h-0 pr-3 raton:py-1 text-xs font-medium text-brand-slate underline underline-offset-2 decoration-brand-border hover:text-brand-ink hover:decoration-brand-slate transition-colors">
    Anular
  </button>
);

// Texto de un registro: normal, o tachado con la constancia
export const TextoRegistro = ({ registro, children }) => (registro?.anulado ? (<>
  <s className="text-brand-gray whitespace-pre-line break-words">{children}</s>
  <span className="block text-xs text-rose-700 mt-0.5 break-words">{textoAnulado(registro, formatFecha)}</span>
</>) : <span className="whitespace-pre-line break-words">{children}</span>);

const AnularModal = ({ registro, onClose, onConfirm }) => {
  const [motivo, setMotivo] = useState('');
  const [falta, setFalta] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef(registro);
  if (registro) ultimo.current = registro;
  const r = ultimo.current;
  useEffect(() => { if (registro) { setMotivo(''); setFalta(''); reset(); } }, [registro, reset]);
  if (!r) return null;
  const enviar = (e) => {
    e.preventDefault();
    if (motivo.trim().length < 3) { setFalta('Escribe por qué se anula.'); return; }
    run(() => onConfirm(r, motivo), 'No se pudo anular. Revisa tu conexión e inténtalo de nuevo.');
  };
  return (
    <Modal isOpen={!!registro} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title="Anular registro" size="sm">
      <form onSubmit={enviar} noValidate className="space-y-4">
        <div className="rounded-xl border border-brand-border bg-brand-bg/60 px-3.5 py-3">
          <p className="text-xs text-brand-slate">{TIPOS_EVENTO[r.tipo]?.label} · {formatFecha(r.fecha?.toDate?.())}</p>
          <p className="text-sm text-brand-ink line-clamp-4 break-words">{r.descripcion}</p>
        </div>
        <p className="text-sm text-brand-slate">
          Queda tachado en el historial, con tu nombre y el motivo. {r.tipo === 'preventivo' ? 'Deja de contar en el cronograma y en la hoja de vida.' : 'Deja de salir en la hoja de vida.'}
        </p>
        <Field label="Motivo" required error={falta}>
          <textarea value={motivo} onChange={e => { setMotivo(e.target.value); setFalta(''); }} autoFocus maxLength={300} aria-invalid={!!falta}
            placeholder="Ej: se registró en el mes equivocado" className={`${fieldClass} h-20 resize-none`} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button type="submit" disabled={busy} className="flex items-center gap-2">{busy && <Spinner size="sm" tone="dark" />} Anular registro</Button>
        </FormActions>
      </form>
    </Modal>
  );
};

export default AnularModal;
