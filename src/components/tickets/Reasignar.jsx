// Elegir quién de T.I. atiende el ticket. Solo un Administrador puede atenderlos (ver firestore.rules).
import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { Button, Field, Spinner } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { personasQueAtienden } from '../../utils/tickets';

const Reasignar = ({ db, user, t, onPasar, onCancelar }) => {
  const [personas, setPersonas] = useState(null);
  const [fallo, setFallo] = useState(false);
  const [elegida, setElegida] = useState('');
  const { busy, error, run } = useAsyncAction();

  useEffect(() => {
    let vigente = true;
    getDocs(collection(db, 'users'))
      .then(s => vigente && setPersonas(personasQueAtienden(s.docs.map(d => d.data()), t.tomadoPor)))
      .catch(e => { console.error(e); if (vigente) setFallo(true); });
    return () => { vigente = false; };
  }, [db, t.tomadoPor]);

  const enviar = (e) => {
    e.preventDefault();
    if (elegida) run(() => onPasar(elegida), 'No se pudo cambiar. Revisa tu conexión e inténtalo de nuevo.');
  };
  const yo = user.nombre || user.email;
  const nadie = personas?.length === 0;

  return (
    <form onSubmit={enviar} className="space-y-3 animate-reveal">
      {fallo || nadie ? (
        <p role="status" className="text-sm text-brand-slate">{fallo ? 'No se pudo leer la lista de personas. Revisa tu conexión.' : 'No hay otra persona con rol de Administrador activa.'}</p>
      ) : (
        <Field label="¿Quién lo atiende?" hint={`${t.creadoPor?.nombre?.split(' ')[0] || 'La persona'} verá el cambio en su ticket.`}>
          <select value={elegida} onChange={e => setElegida(e.target.value)} disabled={!personas || busy} autoFocus className={`${fieldClass} bg-white`}>
            <option value="" disabled>{personas ? 'Elige una persona' : 'Cargando…'}</option>
            {(personas ?? []).map(n => <option key={n} value={n}>{n === yo ? `${n} (tú)` : n}</option>)}
          </select>
        </Field>
      )}
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar} disabled={busy}>Cancelar</Button>
        {!fallo && !nadie && (
          <Button type="submit" size="sm" disabled={busy || !elegida} className="flex items-center gap-1.5">
            {busy && <Spinner size="sm" tone="dark" />} Guardar
          </Button>
        )}
      </div>
    </form>
  );
};

export default Reasignar;
