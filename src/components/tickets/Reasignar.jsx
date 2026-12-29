// Elegir quién de T.I. atiende el ticket. Solo un Administrador puede atenderlos (ver firestore.rules).
// `personas`: [{ uid, nombre, etiqueta }] (ver personasQueAtienden).
import { useState } from 'react';
import { Button, Field, Spinner } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { useEscape } from '../../hooks/usePopover';

const Reasignar = ({ user, t, personas, onPasar, onCancelar }) => {
  const [elegida, setElegida] = useState('');
  const { busy, error, run } = useAsyncAction();
  useEscape(true, () => { if (!busy) onCancelar(); });

  const enviar = (e) => {
    e.preventDefault();
    const persona = personas.find(p => p.uid === elegida);
    if (persona) run(() => onPasar(persona), 'No se pudo cambiar. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <form onSubmit={enviar} className="space-y-3 animate-reveal">
      <Field label="¿Quién lo atiende?" hint={`Le avisamos, y ${t.creadoPor?.nombre?.split(' ')[0] || 'la persona'} verá el cambio en su ticket.`}>
        <select value={elegida} onChange={e => setElegida(e.target.value)} disabled={busy} autoFocus className={`${fieldClass} bg-white`}>
          <option value="" disabled>Elige una persona</option>
          {personas.map(p => <option key={p.uid} value={p.uid}>{p.uid === user.uid ? `${p.etiqueta} (tú)` : p.etiqueta}</option>)}
        </select>
      </Field>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar} disabled={busy}>Cancelar</Button>
        <Button type="submit" size="sm" disabled={busy || !elegida} className="flex items-center gap-1.5">
          {busy && <Spinner size="sm" tone="dark" />} Guardar
        </Button>
      </div>
    </form>
  );
};

export default Reasignar;
