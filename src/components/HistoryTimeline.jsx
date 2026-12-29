import { useMemo } from 'react';
import { History } from 'lucide-react';
import { EmptyState } from './ui';
import { formatFecha, formatFechaHora } from '../utils/format';
import { cambiosLegibles } from '../utils/historial';
import { TextoRegistro } from './puestos/AnularRegistro';

const HistoryTimeline = ({ history }) => {
  const sorted = useMemo(() => {
    if (!history) return [];
    return [...history].sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());
  }, [history]);

  if (sorted.length === 0) {
    return <EmptyState icon={<History size={28} />} title="Sin historial de modificaciones." />;
  }

  return (
    <div className="space-y-3">
      {sorted.map((entry, i) => {
        const cambios = cambiosLegibles(entry.changes);
        return (
        <div key={`${entry.timestamp?.toMillis?.() ?? i}-${entry.action}`} className="bg-brand-bg border border-brand-border p-4 rounded-xl">
          <p className="font-medium text-brand-ink whitespace-pre-line text-sm"><TextoRegistro registro={entry}>{entry.action}</TextoRegistro></p>
          {entry.fechaBaja && (
            <p className="text-xs text-brand-slate mt-1">Fecha de baja: {formatFecha(entry.fechaBaja.toDate())}</p>
          )}
          {cambios.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs">
              {cambios.map((c, j) => (
                <li key={j}><span className="text-brand-slate font-medium">{c.campo}:</span>{' '}
                  <span className="text-brand-gray line-through">{c.de || '—'}</span> → <span className="text-brand-ink font-medium">{c.a || '—'}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-brand-gray mt-2 text-right">
            {formatFechaHora(entry.timestamp?.toDate())} · <span className="text-brand-ember font-medium">{entry.user}</span>
          </p>
        </div>
        );
      })}
    </div>
  );
};

export default HistoryTimeline;
