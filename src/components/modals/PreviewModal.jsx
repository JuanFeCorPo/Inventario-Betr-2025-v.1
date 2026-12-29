import { Fragment, useState, useEffect, useMemo, useRef } from 'react';
import { Modal, Button, StatusBadge, NewBadge, FormActions, FormError, Spinner } from '../ui';
import HistoryTimeline from '../HistoryTimeline';
import { exportItemHistory } from '../../utils/excel';
import useEquipoHistorial from '../../hooks/useEquipoHistorial';
import { getMaintenanceInfo, vaEnCronograma } from '../../utils/maintenance';
import { formatFecha, diaDeTimestamp } from '../../utils/format';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { CATEGORIAS_CON_ESPECIFICACIONES, CAMPOS_ESPECIFICACIONES, CATEGORIAS_CON_CARGADOR } from '../../config/constants';
import { Edit, Archive, Trash2, StickyNote, Download, ClipboardPlus, Monitor, MoveRight } from 'lucide-react';
import { entradasDeEquipo, datosHojaEquipo } from '../../utils/hojaDeVida';
import { TIPOS_EVENTO, nombresPersonas } from '../../utils/puestos';
import DescargarHoja from '../puestos/DescargarHoja';
import { EventoModal } from '../puestos/PuestoModals';
import AnularModal, { BotonAnular, TextoRegistro } from '../puestos/AnularRegistro';
import { sePuedeAnular } from '../../utils/historial';

const Field = ({ label, value }) => (
  <div>
    <p className="text-xs text-brand-gray mb-0.5">{label}</p>
    <p className="text-brand-ink font-medium text-sm [overflow-wrap:anywhere]">{value || '—'}</p>
  </div>
);

const PreviewModal = ({ isOpen, onClose, item: itemProp, isAdmin, db, onEdit, onDeactivate, onDelete, onAddNote, onRegistrarEvento, onAnular, puesto = null, onAbrirPuesto, onTrasladar, enfocar = null }) => {
  const [noteOpen,   setNoteOpen]   = useState(false);
  const [eventoOpen, setEventoOpen] = useState(false);
  const [porAnular,  setPorAnular]  = useState(null);
  const [note,       setNote]       = useState('');
  const { busy: savingNote, error: noteError, run: runNote, reset: resetNote } = useAsyncAction();

  // Al cerrar, el padre limpia el equipo: se conserva el último para que la salida animada tenga contenido.
  const lastItem = useRef(itemProp);
  if (itemProp) lastItem.current = itemProp;
  const item = itemProp ?? lastItem.current;

  const historial = useEquipoHistorial(db, item?.id);

  // El historial se arma de tres fuentes: la entrada de creación (sintetizada,
  // nunca se escribe en Firestore), el historial legado embebido (equipos
  // antiguos) y la subcolección nueva — ver useInventory.js.
  const combinedHistory = useMemo(() => {
    if (!item) return [];
    const synthetic = item.createdAt
      ? [{ timestamp: item.createdAt, user: item.addedByEmail ?? '—', action: 'Equipo creado en el inventario.' }]
      : [];
    return [...synthetic, ...(item.history ?? []), ...historial];
  }, [item, historial]);

  // Hoja de vida F-MAN-03: lo que del historial va en el formato (más reciente arriba)
  const entradasHoja = useMemo(() => entradasDeEquipo(historial, { conAnulados: true }).reverse(), [historial]);

  // Otro equipo, o cerrar: la nota a medio escribir no pasa de uno a otro
  useEffect(() => { setNoteOpen(false); setNote(''); }, [item?.id, isOpen]);

  // Al volver de Editar, Dar de baja…, el foco queda en el botón que se usó
  useEffect(() => {
    if (isOpen && enfocar) [...document.querySelectorAll(`[data-accion="${enfocar}"]`)].find(b => b.offsetParent)?.focus({ preventScroll: true });
  }, [isOpen, enfocar]);

  if (!item) return null;

  const maintenanceInfo = getMaintenanceInfo(item);

  const handleAddNote = () => {
    if (!note.trim()) return;
    runNote(async () => {
      await onAddNote(item.id, note.trim());
      setNote('');
      setNoteOpen(false);
    }, 'No se pudo guardar la nota. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <>
    <Modal isOpen={isOpen} onClose={onClose} ruta sucio={noteOpen && !!note.trim()} title="Detalle del equipo" size="lg">
      <div className="space-y-5">
        {/* Encabezado */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-brand-ink">{item.nombre}</h3>
            <p className="text-xs text-brand-gray font-mono mt-0.5">{item.numeroInventario}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <StatusBadge status={item.estado} />
            {item.condicion === 'Nuevo' && <NewBadge />}
          </div>
        </div>

        {/* Dónde está: su puesto manda; sin puesto, se puede asignar a uno */}
        {(puesto || (isAdmin && item.estado !== 'De Baja')) && (
          <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
            <Monitor size={18} className="text-brand-slate flex-shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] sm:basis-40">
              <p className="text-sm font-semibold text-brand-ink line-clamp-2 break-words">{puesto ? puesto.nombre : 'Sin puesto'}{puesto?.archivado ? ' (archivado)' : ''}</p>
              <p className="text-xs text-brand-gray truncate">
                {puesto ? nombresPersonas(puesto.personas) || 'Sin persona asignada' : 'No está en ningún puesto de trabajo'}
              </p>
            </div>
            {puesto && <Button variant="secondary" size="sm" onClick={() => onAbrirPuesto(puesto)}>Abrir puesto</Button>}
            {isAdmin && item.estado !== 'De Baja' && (
              <Button variant="secondary" size="sm" data-accion="trasladar" onClick={() => onTrasladar(item)} className="flex items-center gap-1.5">
                <MoveRight size={13} aria-hidden="true" /> {puesto ? 'Trasladar' : 'Asignar a un puesto'}
              </Button>
            )}
          </div>
        )}

        {/* Ficha de datos */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-brand-bg/60 border border-brand-border rounded-xl p-4">
          <Field label="Categoría" value={item.categoria} />
          <Field label="Condición" value={item.condicion ?? 'Usado'} />
          <Field label="Nº de inventario" value={item.numeroInventario} />
          <Field label="Nº de serial" value={item.numeroSerial} />
          {CATEGORIAS_CON_CARGADOR.includes(item.categoria) && <Field label="Cargador" value={item.cargador} />}
          {!puesto && <Field label="Encargado" value={item.personaEncargada} />}
          <Field label="Fecha de ingreso" value={formatFecha(diaDeTimestamp(item.fechaIngreso))} />
          {item.estado === 'De Baja' && (
            <Field label="Fecha de baja" value={formatFecha(diaDeTimestamp(item.fecha_baja))} />
          )}
          {item.motivo_baja && <Field label="Motivo de baja" value={item.motivo_baja} />}
          {maintenanceInfo && (
            <Field label="Próximo mantenimiento"
              value={`${formatFecha(maintenanceInfo.proximaFecha)} ${maintenanceInfo.urgencia === 'vencido' ? '(vencido)' : ''}`} />
          )}
          {item.sinMantenimiento === true && (
            <Field label="Mantenimiento" value="Excluido (sin uso)" />
          )}
        </div>

        {/* Especificaciones técnicas */}
        {CATEGORIAS_CON_ESPECIFICACIONES.includes(item.categoria) && (
          <div>
            <p className="text-xs text-brand-gray mb-1">Especificaciones técnicas</p>
            {CAMPOS_ESPECIFICACIONES.some(({ key }) => item[key]) ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-brand-bg/60 border border-brand-border rounded-xl p-4">
                {CAMPOS_ESPECIFICACIONES.filter(({ key }) => item[key]).map(({ key, label }) => (
                  <Field key={key} label={label} value={item[key]} />
                ))}
              </div>
            ) : <p className="text-sm text-brand-gray">Sin registrar.{isAdmin ? ' Se agregan en Editar.' : ''}</p>}
          </div>
        )}

        {item.accesorios && (
          <div>
            <p className="text-xs text-brand-gray mb-1">Adicionales o accesorios</p>
            <p className="text-brand-slate text-sm bg-brand-bg/60 border border-brand-border rounded-xl p-3">{item.accesorios}</p>
          </div>
        )}

        {/* Observaciones */}
        <div>
          <p className="text-xs text-brand-gray mb-1">Observaciones</p>
          <p className="text-brand-slate text-sm bg-brand-bg/60 border border-brand-border rounded-xl p-3">
            {item.observaciones || <span className="italic text-brand-gray">Sin observaciones.</span>}
          </p>
        </div>

        {/* Hoja de vida (F-MAN-03) */}
        <div>
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <p className="text-sm font-semibold text-brand-ink">
              Hoja de vida <span className="text-xs font-normal text-brand-gray">· F-MAN-03</span>
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              {isAdmin && onRegistrarEvento && item.estado !== 'De Baja' && (
                <button onClick={() => setEventoOpen(true)}
                  className="flex items-center gap-1.5 text-xs text-brand-ember vidrio px-3 py-1.5 min-h-11 raton:min-h-0 rounded-lg font-medium transition-colors">
                  <ClipboardPlus size={12} /> Registrar
                </button>
              )}
              <DescargarHoja size="sm" crearDatos={() => datosHojaEquipo(item, historial)} />
            </div>
          </div>
          {entradasHoja.length === 0 ? (
            <p className="text-sm text-brand-gray italic bg-brand-bg/60 border border-brand-border rounded-xl p-3">
              Sin mantenimientos ni novedades registrados.
            </p>
          ) : (
            <ol className="max-h-[30vh] overflow-y-auto divide-y divide-brand-border border border-brand-border rounded-xl">
              {entradasHoja.map((e, i) => {
                const t = TIPOS_EVENTO[e.tipo] ?? TIPOS_EVENTO.nota;
                return (
                  <li key={i} className="grid grid-cols-[80px_1fr] sm:grid-cols-[84px_92px_1fr] gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <span className="text-xs text-brand-gray tabular-nums pt-0.5">{e.fecha ? formatFecha(e.fecha) : '—'}</span>
                    <span><span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${t.cls}`}>{t.label}</span></span>
                    <div className="col-span-2 sm:col-span-1 text-brand-ink break-words">
                      <TextoRegistro registro={e.registro}>{e.descripcion}</TextoRegistro>
                      {(e.reporta || e.responsable) && (
                        <span className="block text-xs text-brand-gray">{e.reporta ? `Reporta: ${e.reporta}` : e.responsable}</span>
                      )}
                      {isAdmin && onAnular && sePuedeAnular(e.registro) && <BotonAnular registro={e.registro} onClick={setPorAnular} />}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Trazabilidad */}
        <div>
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <p className="text-sm font-semibold text-brand-ink">Trazabilidad</p>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button onClick={() => { setNoteOpen(p => !p); resetNote(); }} aria-expanded={noteOpen}
                  className="flex items-center gap-1.5 text-xs text-brand-ember vidrio px-3 py-1.5 min-h-11 raton:min-h-0 rounded-lg font-medium transition-colors">
                  <StickyNote size={12} /> Agregar nota
                </button>
              )}
              <button onClick={() => exportItemHistory({ ...item, history: combinedHistory })}
                className="flex items-center gap-1.5 text-xs text-brand-slate hover:text-brand-ink vidrio px-3 py-1.5 min-h-11 raton:min-h-0 rounded-lg font-medium transition-colors">
                <Download size={12} /> Exportar
              </button>
            </div>
          </div>

          {noteOpen && (
            <div className="mb-3 animate-reveal space-y-2">
              <div className="flex items-center gap-2">
                <input value={note} onChange={e => setNote(e.target.value)} placeholder="Escribe una nota…"
                  aria-label="Nota para la trazabilidad" autoFocus autoComplete="off"
                  onKeyDown={e => e.key === 'Enter' && handleAddNote()}
                  className={`${fieldClass} flex-1`} />
                <Button variant="primary" size="sm" className="flex items-center gap-1.5" disabled={savingNote || !note.trim()} onClick={handleAddNote}>
                  {savingNote && <Spinner size="sm" tone="dark" />} Guardar
                </Button>
              </div>
              <FormError>{noteError}</FormError>
            </div>
          )}

          <div className="max-h-[35vh] overflow-y-auto pr-1">
            <HistoryTimeline history={combinedHistory} />
          </div>
        </div>

        {/* Acciones */}
        {isAdmin && (<>
          {/* En celular, Eliminar va al final del contenido y no en la barra fija, lejos de Editar */}
          <Button variant="dangerGhost" data-accion="delete" onClick={onDelete} className="sm:hidden w-full flex items-center justify-center gap-1.5">
            <Trash2 size={14} /> Eliminar equipo
          </Button>
          <FormActions>
            <Button variant="dangerGhost" data-accion="delete" onClick={onDelete} className="hidden sm:flex items-center gap-1.5 mr-auto">
              <Trash2 size={14} /> Eliminar
            </Button>
            {item.estado !== 'De Baja' && (
              <Button variant="secondary" data-accion="deactivate" onClick={onDeactivate} className="flex items-center gap-1.5">
                <Archive size={14} /> Dar de baja
              </Button>
            )}
            <Button variant="primary" data-accion="edit" onClick={onEdit} className="flex items-center gap-1.5">
              <Edit size={14} /> Editar
            </Button>
          </FormActions>
        </>)}
      </div>
    </Modal>
    <AnularModal registro={porAnular} onClose={() => setPorAnular(null)} onConfirm={async (r, motivo) => { await onAnular(item, r, motivo); setPorAnular(null); }} />
    {onRegistrarEvento && (
      <EventoModal isOpen={eventoOpen} onClose={() => setEventoOpen(false)}
        aviso={(tipo) => [
          puesto && !puesto.archivado ? <>Queda en su ficha y en la hoja de vida de <span className="font-medium text-brand-slate">{puesto.nombre}</span>. </> : 'Queda en la ficha de este equipo. ',
          tipo === 'preventivo' && vaEnCronograma(item) ? 'También actualiza su próximo mantenimiento.' : '',
        ].map((x, i) => <Fragment key={i}>{x}</Fragment>)}
        onConfirm={async (ev) => { await onRegistrarEvento(item, ev); setEventoOpen(false); }} />
    )}
    </>
  );
};

export default PreviewModal;
