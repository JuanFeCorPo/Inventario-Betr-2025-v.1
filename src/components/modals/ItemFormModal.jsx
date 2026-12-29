import { useState, useEffect, useMemo, useRef } from 'react';
import { Timestamp } from 'firebase/firestore';
import { ChevronDown, Monitor, MoveRight } from 'lucide-react';
import { Modal, Button, BotonCancelar, DiscardChangesModal, Spinner, Field, FormActions } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import { CATEGORIAS, ESTADOS, CONDICIONES, FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT, CATEGORIAS_CON_ESPECIFICACIONES, CAMPOS_ESPECIFICACIONES, CATEGORIAS_CON_CARGADOR } from '../../config/constants';
import { findDuplicateConflicts } from '../../utils/duplicates';
import { hoyLocal, fechaDeISO, isoDeTimestamp } from '../../utils/format';
import { agruparPuestos, saleAlQuedar } from '../../utils/puestos';
import { vaEnCronograma } from '../../utils/maintenance';
import { soloCambios } from '../../utils/historial';
import { DuplicateWarningModal } from './OtherModals';
import useAsyncAction from '../../hooks/useAsyncAction';

// Select nativo (mantiene validación/teclado del navegador) con flecha propia
// en vez de la del sistema operativo, que se veía enorme e inconsistente.
const SelectField = ({ className = '', children, ...props }) => (
  <div className="relative self-start w-full">
    <select {...props} className={`${className} appearance-none pr-9 cursor-pointer`}>
      {children}
    </select>
    <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-brand-gray" />
  </div>
);

const SectionTitle = ({ children }) => (
  <h3 className="md:col-span-2 text-sm font-bold text-brand-ink pt-2 border-t border-brand-border first:border-t-0 first:pt-0">{children}</h3>
);

const NUEVO = { nombre: '', categoria: CATEGORIAS[0], estado: 'Disponible', condicion: 'Nuevo', numeroSerial: '', numeroInventario: '', observaciones: '', personaEncargada: '' };

// El formulario como se guarda: sin los campos que no aplican a la categoría
const paraGuardar = (crudo) => {
  const data = { ...crudo };
  if (vaEnCronograma(data)) {
    data.sinMantenimiento = data.sinMantenimiento === true;
    data.frecuenciaMantenimientoMeses = Number(data.frecuenciaMantenimientoMeses) || FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT;
  } else {
    delete data.frecuenciaMantenimientoMeses;
    delete data.sinMantenimiento;
  }
  if (CATEGORIAS_CON_CARGADOR.includes(data.categoria)) data.cargador = (data.cargador ?? '').trim().toUpperCase();
  else delete data.cargador;
  if (!CATEGORIAS_CON_ESPECIFICACIONES.includes(data.categoria)) {
    CAMPOS_ESPECIFICACIONES.forEach(({ key }) => delete data[key]);
  }
  return data;
};

// `puestos`: si viene, al añadir se puede dejar el equipo ya en su puesto.
const ItemFormModal = ({ isOpen, onClose, onSave, currentItem, items = [], puestos = [], encargados = [], onAddEncargado, puesto = null, onAbrirPuesto, onTrasladar }) => {
  const [item, setItem] = useState({});
  const [motivoEstado, setMotivoEstado] = useState('');
  const { busy: saving, error, run, reset } = useAsyncAction();
  const [errors, setErrors] = useState({});
  const [conflicts, setConflicts] = useState([]);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [askDiscard, setAskDiscard] = useState(null); // qué hacer si se descartan los cambios
  const initial = useRef('');
  const formRef = useRef(null);
  const [puestoId, setPuestoId] = useState('');
  const otroMas = useRef(false); // se oprimió "Guardar y añadir otro"
  const gruposPuestos = useMemo(() => agruparPuestos(puestos).flatMap(a => a.grupos.map(g => ({ ...g, area: a.area }))), [puestos]);
  const elegido = puestos.find(p => p.id === puestoId) ?? null;
  const f = fieldClass;

  useEffect(() => {
    if (!isOpen) return;
    reset();
    setErrors({});
    setMotivoEstado('');
    setConflicts([]);
    setSpecsOpen(!!currentItem && CAMPOS_ESPECIFICACIONES.some(({ key }) => currentItem[key]));
    setAskDiscard(null);
    setPuestoId('');
    const next = currentItem
      ? { ...currentItem, condicion: currentItem.condicion ?? 'Usado', fechaIngreso: isoDeTimestamp(currentItem.fechaIngreso) }
      : { ...NUEVO, fechaIngreso: hoyLocal() };
    setItem(next);
    initial.current = JSON.stringify(next);
  }, [isOpen, currentItem, reset]);

  const handleChange = e => {
    const { name, type, checked, value } = e.target;
    setItem(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }));
  };
  const estadoChanged = currentItem && item.estado !== currentItem.estado;
  const saleDelPuesto = estadoChanged && saleAlQuedar(item.estado, puesto);
  const reactivando = currentItem?.estado === 'De Baja' && item.estado !== 'De Baja';
  // Un equipo dado de baja se edita mostrando su estado real ("De Baja"), no el primero de la lista.
  const estadoOptions = currentItem?.estado === 'De Baja' ? ['De Baja', ...ESTADOS] : ESTADOS;

  // Cerrar con cambios sin guardar lo pregunta Modal (`sucio`); `salir` es para las otras salidas (Trasladar, Abrir puesto)
  const isDirty = JSON.stringify(item) !== initial.current || motivoEstado !== '' || puestoId !== '';
  const salir = (accion) => { if (isDirty && !saving) setAskDiscard(() => accion); else accion(); };

  // Validación propia (formulario con noValidate): el mensaje sale junto al campo y se anuncia.
  const validate = () => {
    const next = {};
    const fechaOriginal = initial.current ? JSON.parse(initial.current).fechaIngreso : '';
    if (!item.nombre?.trim()) next.nombre = 'Escribe el nombre del equipo.';
    if (!item.numeroInventario?.trim()) next.numeroInventario = 'Escribe el número de inventario.';
    if (!item.fechaIngreso) next.fechaIngreso = 'Elige la fecha de ingreso.';
    else if (item.fechaIngreso > hoyLocal() && item.fechaIngreso !== fechaOriginal) next.fechaIngreso = 'La fecha no puede ser futura.';
    return next;
  };

  // Al enviar se revisa la duplicidad: si hay choque se muestra el aviso con
  // el equipo culpable (puede estar dado de baja y no verse en el listado).
  const handleSave = (e) => {
    e.preventDefault();
    if (saving) return;
    reset();

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }

    const duplicates = findDuplicateConflicts(items, currentItem, item);
    if (duplicates.length > 0) { setConflicts(duplicates); return; }

    persist();
  };

  const persist = async () => {
    setConflicts([]);
    // Al editar se guarda solo lo que se cambió: el resto pudo cambiar mientras el formulario estaba abierto
    const data = currentItem ? { id: currentItem.id, ...soloCambios(paraGuardar(JSON.parse(initial.current)), paraGuardar(item)) } : paraGuardar(item);
    if (data.fechaIngreso) data.fechaIngreso = Timestamp.fromDate(fechaDeISO(data.fechaIngreso));
    const otro = otroMas.current;
    const ok = await run(async () => {
      // En un puesto, el Encargado lo define el puesto: aquí no se escribe
      if (puesto || elegido) delete data.personaEncargada;
      else if (data.personaEncargada?.trim()) await onAddEncargado?.(data.personaEncargada);
      await onSave(data, motivoEstado, { puesto: elegido, otro });
    }, 'No se pudo guardar. Revisa tu conexión o tus permisos e inténtalo de nuevo.');
    if (!ok || !otro) return;
    // Lo que suele repetirse en una tanda se conserva; lo propio de cada equipo se limpia
    const next = { ...NUEVO, categoria: item.categoria, estado: item.estado, condicion: item.condicion, fechaIngreso: item.fechaIngreso };
    setItem(next);
    initial.current = JSON.stringify(next);
    setPuestoId('');
    requestAnimationFrame(() => formRef.current?.querySelector('[name="nombre"]')?.focus());
  };

  return (
    <>
    <Modal isOpen={isOpen} onClose={onClose} ocupado={saving && !error} enCola={saving && !!error} sucio={isDirty} title={currentItem ? 'Modificar equipo' : 'Añadir equipo'}>
      <form ref={formRef} onSubmit={handleSave} noValidate>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          <SectionTitle>Identificación</SectionTitle>
          <Field label="Nombre del equipo" required error={errors.nombre} className="md:col-span-2">
            <input name="nombre" value={item.nombre??''} onChange={handleChange} placeholder="Ej: Laptop Lenovo ThinkPad E14"
              autoFocus aria-required="true" aria-invalid={!!errors.nombre} className={f} />
          </Field>
          <Field label="Categoría" required>
            <SelectField name="categoria" value={item.categoria??''} onChange={handleChange} className={f}>
              {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
            </SelectField>
          </Field>
          <Field label="Nº de inventario" required error={errors.numeroInventario}>
            <input name="numeroInventario" value={item.numeroInventario??''} onChange={handleChange} placeholder="Ej: BM-INV-0123"
              autoComplete="off" aria-required="true" aria-invalid={!!errors.numeroInventario} className={f} />
          </Field>
          <Field label="Nº de serial" className={CATEGORIAS_CON_CARGADOR.includes(item.categoria) ? '' : 'md:col-span-2'}>
            <input name="numeroSerial" value={item.numeroSerial??''} onChange={handleChange} autoComplete="off" className={f} />
          </Field>
          {CATEGORIAS_CON_CARGADOR.includes(item.categoria) && (
            <Field label="Cargador" hint={`Nº de inventario del cargador de este ${item.categoria === 'Smartphones' ? 'celular' : 'portátil'}.`}>
              <input name="cargador" value={item.cargador??''} onChange={handleChange} placeholder="Ej: BM-INV-0226"
                autoComplete="off" className={`${f} font-mono`} />
            </Field>
          )}

          <SectionTitle>Estado y asignación</SectionTitle>
          {!currentItem && puestos.length > 0 && (
            <Field label="Puesto (opcional)" className="md:col-span-2" hint={elegido ? `${item.estado === 'Disponible' ? 'Pasa a En Uso y queda' : 'Queda'} anotado en la hoja de vida del puesto.` : 'Si ya va para un puesto, elígelo aquí.'}>
              <SelectField value={puestoId} onChange={e => setPuestoId(e.target.value)} className={f}>
                <option value="">Sin puesto, queda en stock</option>
                {gruposPuestos.map(g => (
                  <optgroup key={`${g.area}-${g.nombre}`} label={`${g.nombre} · ${g.area}`}>
                    {g.puestos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </optgroup>
                ))}
              </SelectField>
            </Field>
          )}
          <Field label="Estado" hint={reactivando ? 'Al cambiar el estado, el equipo vuelve al inventario activo.'
            : saleDelPuesto ? <span role="status" className="text-amber-900">Al guardar <b className="font-semibold">sale de {puesto.nombre}</b> y queda anotado en su hoja de vida. Si sigue ahí, elige otro estado.</span> : undefined}>
            <SelectField name="estado" value={item.estado??'Disponible'} onChange={handleChange} className={f}>
              {estadoOptions.map(e => <option key={e} value={e}>{e}</option>)}
            </SelectField>
            {!estadoChanged && currentItem?.estado === 'Disponible' && puesto && !puesto.archivado && (
              <span className="mt-1.5 flex items-center gap-x-2 flex-wrap text-xs text-amber-900">
                Está en un puesto, pero dice Disponible.
                <button type="button" onClick={(e) => { e.preventDefault(); setItem(prev => ({ ...prev, estado: 'En Uso' })); }}
                  className="py-1 min-h-11 raton:min-h-0 font-semibold text-brand-ember underline underline-offset-2">Pasar a En Uso</button>
              </span>
            )}
          </Field>
          <Field label="Condición">
            <SelectField name="condicion" value={item.condicion??'Nuevo'} onChange={handleChange} className={f}>
              {CONDICIONES.map(c => <option key={c} value={c}>{c}</option>)}
            </SelectField>
          </Field>
          {puesto ? (
            <div>
              <p className="text-xs font-semibold text-brand-slate mb-1.5">Encargado</p>
              <p className="flex items-center gap-2 text-sm font-medium text-brand-ink py-1">
                <Monitor size={15} className="text-brand-slate flex-shrink-0" aria-hidden="true" /> {puesto.nombre}{puesto.archivado ? ' (archivado)' : ''}
              </p>
              <p className="text-xs text-brand-gray">Lo define su puesto. Para cambiarlo, traslada el equipo.</p>
              <div className="flex gap-2 mt-2">
                <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={() => salir(() => onTrasladar(currentItem))} className="flex items-center gap-1.5"><MoveRight size={13} aria-hidden="true" /> Trasladar</Button>
                <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={() => salir(() => onAbrirPuesto(puesto))}>Abrir puesto</Button>
              </div>
            </div>
          ) : elegido ? null : (
          <Field label="Encargado" hint="Persona que tiene el equipo. Déjalo vacío si no está asignado.">
            <input name="personaEncargada" value={item.personaEncargada??''} onChange={handleChange}
              list="encargados-sugeridos" autoComplete="off" className={f} />
            <datalist id="encargados-sugeridos">
              {encargados.map(nombre => <option key={nombre} value={nombre} />)}
            </datalist>
            {item.estado === 'Disponible' && item.personaEncargada?.trim() && !/^betrmedia$/i.test(item.personaEncargada.trim()) && (
              <span className="mt-1.5 flex items-center gap-2 flex-wrap text-xs text-amber-900">
                Tiene encargado, pero sigue Disponible.
                <button type="button" onClick={(e) => { e.preventDefault(); setItem(prev => ({ ...prev, estado: 'En Uso' })); }}
                  className="py-1 font-semibold text-brand-ember underline underline-offset-2">Pasar a En Uso</button>
              </span>
            )}
          </Field>
          )}
          <Field label="Fecha de ingreso" required error={errors.fechaIngreso}>
            <input type="date" name="fechaIngreso" value={item.fechaIngreso??''} max={hoyLocal()} onChange={handleChange}
              aria-required="true" aria-invalid={!!errors.fechaIngreso} className={f} />
          </Field>

          {estadoChanged && (
            <div className="md:col-span-2 bg-brand-orange/10 border border-brand-orange/20 rounded-xl p-3 animate-reveal">
              <Field label="Motivo del cambio de estado (opcional)" hint="Se guarda en la trazabilidad del equipo, sin modificar las observaciones.">
                <textarea value={motivoEstado} onChange={e => setMotivoEstado(e.target.value)}
                  placeholder="Ej: se envió a mantenimiento por falla de pantalla…"
                  className={`${f} h-16 resize-none`} />
              </Field>
            </div>
          )}

          {vaEnCronograma(item) && (<>
            <SectionTitle>Mantenimiento</SectionTitle>
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              {!item.sinMantenimiento && (
                <Field label="Frecuencia de mantenimiento (meses)" hint="Solo cuenta si no tiene mes programado en el cronograma.">
                  <input type="number" name="frecuenciaMantenimientoMeses" min="1"
                    value={item.frecuenciaMantenimientoMeses ?? FRECUENCIA_MANTENIMIENTO_MESES_DEFAULT}
                    onChange={handleChange} className={f} />
                </Field>
              )}
              <label className="flex items-start gap-2 cursor-pointer pb-2.5">
                <input type="checkbox" name="sinMantenimiento" checked={item.sinMantenimiento === true}
                  onChange={handleChange} className="mt-0.5 w-4 h-4 rounded border-brand-border flex-shrink-0" />
                <span className="text-sm text-brand-slate leading-tight">
                  No requiere mantenimiento preventivo
                  <span className="block text-xs text-brand-gray mt-0.5">Ej. equipos en backup sin uso.</span>
                </span>
              </label>
            </div>
          </>)}

          {CATEGORIAS_CON_ESPECIFICACIONES.includes(item.categoria) && (
            <div className="md:col-span-2 border border-brand-border rounded-xl overflow-hidden">
              <button type="button" onClick={() => setSpecsOpen(p => !p)} aria-expanded={specsOpen}
                className="w-full flex items-center justify-between gap-2 px-3.5 min-h-11 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-bg/70 transition-colors">
                <span>
                  Especificaciones técnicas
                  <span className="text-brand-gray font-normal ml-1.5">(opcional)</span>
                </span>
                <ChevronDown size={15} className={`text-brand-gray transition-transform duration-200 ${specsOpen ? 'rotate-180' : ''}`} />
              </button>
              {specsOpen && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 px-3.5 pb-3.5 pt-1 animate-reveal">
                  {CAMPOS_ESPECIFICACIONES.map(({ key, label }) => (
                    <Field key={key} label={label}>
                      <input name={key} value={item[key] ?? ''} onChange={handleChange} autoComplete="off" className={f} />
                    </Field>
                  ))}
                </div>
              )}
            </div>
          )}

          <SectionTitle>Notas</SectionTitle>
          <Field label="Adicionales o accesorios" hint="Lo que viene con el equipo. Ej: batería adicional, cargador, memoria SD." className="md:col-span-2">
            <input name="accesorios" value={item.accesorios??''} onChange={handleChange} autoComplete="off" className={f} />
          </Field>
          <Field label="Observaciones" className="md:col-span-2">
            <textarea name="observaciones" value={item.observaciones??''} onChange={handleChange}
              className={`${f} h-24 resize-none`} />
          </Field>
        </div>

        <FormActions error={error}>
          <BotonCancelar disabled={saving} />
          {!currentItem && (
            <Button variant="secondary" type="button" disabled={saving} onClick={(e) => { otroMas.current = true; handleSave(e); }}>Guardar y <span className="max-sm:hidden">añadir </span>otro</Button>
          )}
          <Button variant="primary" type="submit" disabled={saving} onClick={() => { otroMas.current = false; }} className="flex items-center gap-2">
            {saving && <Spinner size="sm" tone="dark" />}
            {saving ? 'Guardando…' : saleDelPuesto ? 'Guardar y retirar del puesto' : 'Guardar'}
          </Button>
        </FormActions>
      </form>
    </Modal>

    <DiscardChangesModal isOpen={!!askDiscard} onClose={() => setAskDiscard(null)} onConfirm={() => { const accion = askDiscard; setAskDiscard(null); accion(); }} />
    <DuplicateWarningModal
      isOpen={conflicts.length > 0}
      onClose={() => setConflicts([])}
      onConfirm={persist}
      conflicts={conflicts}
    />
    </>
  );
};

export default ItemFormModal;
