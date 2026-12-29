import { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Trash2, Search, ArrowRight, AlertTriangle, MoveRight, Users as UsersIcon } from 'lucide-react';
import { Modal, Button, BotonCancelar, Field, FormActions, Spinner, StatusDot } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { hoyLocal, formatFecha, isoDeTimestamp } from '../../utils/format';
import { soloCambios } from '../../utils/historial';
import { coincide, camposPuesto } from '../../utils/buscar';
import { CATEGORY_ICONS } from '../../config/categoryIcons';
import {
  AREAS, TIPOS_EVENTO, correoValido, etiquetaEquipo, etiquetaCasilla, casillaEnFrase, casillaDe,
  candidatosParaCasilla, gruposDelArea, grupoDe, agruparPuestos, equiposDelPuesto, SIN_GRUPO,
  mismoNombre,
} from '../../utils/puestos';

// Estados en los que puede quedar un equipo al salir de un puesto.
const ESTADOS_SALIDA = ['Disponible', 'En Mantenimiento', 'Fuera de Servicio'];
const OTRO_GRUPO = '__otro__';

const SaveButton = ({ busy, children, busyText = 'Guardando…', variant = 'primary', disabled = false }) => (
  <Button variant={variant} type="submit" disabled={busy || disabled} className="flex items-center gap-2">
    {busy && <Spinner size="sm" tone="dark" />}
    {busy ? busyText : children}
  </Button>
);

// Botones segmentados con flechas (radiogroup accesible): Área, tipo de registro, pestañas.
const Segmentado = ({ label, opciones, valor, onChange, className = '' }) => {
  const refs = useRef([]);
  const mover = (e, i) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + opciones.length) % opciones.length;
    onChange(opciones[j].value);
    refs.current[j]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-1 p-1 vidrio rounded-xl ${className}`} style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
      {opciones.map((o, i) => (
        <button key={o.value} ref={el => { refs.current[i] = el; }} type="button" role="radio" aria-checked={valor === o.value}
          tabIndex={valor === o.value ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={e => mover(e, i)}
          className={`h-11 raton:h-9 rounded-lg text-xs min-[400px]:text-sm font-medium transition truncate px-1 sm:px-2 ${valor === o.value ? 'bg-white text-brand-ink shadow-card' : 'text-brand-slate hover:text-brand-ink'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
};

// ── Crear / editar puesto ──────────────────────
// Nombre, área, equipo de trabajo (la carpeta de Drive) y personas. Al crear, la
// pantalla abre la hoja del puesto para llenar sus casillas.
export const PuestoFormModal = ({ isOpen, onClose, onSave, puesto, puestos = [], onEliminar }) => {
  const [form, setForm] = useState(null);
  const inicial = useRef('');
  const abierto = useRef(null);
  const [errors, setErrors] = useState({});
  const { busy, error, run, reset } = useAsyncAction();

  // Se llena al abrir. Si el puesto cambia mientras se edita (otro lo guardó), lo escrito sigue ahí.
  useEffect(() => {
    if (!isOpen) { abierto.current = null; return; }
    const cual = puesto?.id ?? 'nuevo';
    if (abierto.current === cual) return;
    abierto.current = cual;
    const g = puesto ? grupoDe(puesto) : null;
    const vacio = {
      nombre: puesto?.nombre ?? '',
      area: puesto?.area ?? AREAS[0],
      grupo: g && g.nombre !== SIN_GRUPO ? g.nombre : '',
      grupoNuevo: '',
      personas: puesto?.personas?.length ? puesto.personas : [{ nombre: '', correo: '' }],
      observaciones: puesto?.observaciones ?? '',
    };
    setForm(vacio);
    inicial.current = JSON.stringify(vacio);
    setErrors({});
    reset();
  }, [isOpen, puesto, reset]);

  const grupos = useMemo(() => (form ? gruposDelArea(puestos, form.area) : []), [puestos, form]);

  if (!form) return null;
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: '' })); };
  const setPersona = (i, k, v) => set('personas', form.personas.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const escribiendoGrupo = form.grupo === OTRO_GRUPO;
  const repetido = form.nombre !== (puesto?.nombre ?? '') ? mismoNombre(puestos, form.nombre, puesto?.id) : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = {};
    if (!form.nombre.trim()) next.nombre = 'Escribe el nombre del puesto.';
    if (escribiendoGrupo && !form.grupoNuevo.trim()) next.grupoNuevo = 'Escribe el nombre del equipo de trabajo.';
    if (form.personas.some(p => !correoValido(p.correo.trim()))) next.personas = 'Revisa los correos: falta el @ o el dominio.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const nombreGrupo = escribiendoGrupo ? form.grupoNuevo.trim() : form.grupo;
    const existente = grupos.find(g => g.nombre === nombreGrupo);
    const grupoOrden = existente?.orden ?? Math.max(0, ...grupos.map(g => (g.orden < 900 ? g.orden : 0))) + 1;
    const datos = { nombre: form.nombre, area: form.area, personas: form.personas, observaciones: form.observaciones };
    const antes = JSON.parse(inicial.current);
    const cambiaGrupo = nombreGrupo !== antes.grupo || form.area !== antes.area;
    run(() => onSave({
      ...(puesto ? { id: puesto.id, ...soloCambios(antes, datos) } : datos),
      ...(!puesto || cambiaGrupo ? { grupo: nombreGrupo, grupoOrden } : {}),
    }), 'No se pudo guardar el puesto. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={JSON.stringify(form) !== inicial.current} title={puesto ? 'Editar puesto' : 'Nuevo puesto'}>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Field label="Nombre del puesto" required error={errors.nombre} hint={repetido
          ? <span role="status" className="text-amber-900">Ya hay un puesto con ese nombre en {grupoDe(repetido).nombre} · {repetido.area}. Puedes guardarlo, pero será difícil distinguirlos.</span>
          : 'Ej: "Optimización #7" o "Coor. Contable"'}>
          <input value={form.nombre} onChange={e => set('nombre', e.target.value)} autoFocus
            aria-required="true" aria-invalid={!!errors.nombre} className={fieldClass} />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="text-xs font-semibold text-brand-slate mb-1.5 block" id="area-label">Área</span>
            <Segmentado label="Área" valor={form.area} onChange={v => { set('area', v); set('grupo', ''); }}
              opciones={AREAS.map(a => ({ value: a, label: a }))} />
          </div>
          <Field label="Equipo de trabajo" error={errors.grupoNuevo} hint={escribiendoGrupo ? undefined : 'Como las carpetas de Drive: Optimización, Diseño…'}>
            {escribiendoGrupo ? (
              <div className="flex gap-2">
                <input value={form.grupoNuevo} onChange={e => set('grupoNuevo', e.target.value)} autoFocus placeholder="Nombre del equipo de trabajo"
                  aria-invalid={!!errors.grupoNuevo} className={fieldClass} />
                <Button type="button" variant="ghost" size="sm" onClick={() => set('grupo', '')}>Elegir</Button>
              </div>
            ) : (
              <select value={form.grupo} onChange={e => set('grupo', e.target.value)} className={fieldClass}>
                <option value="">Sin equipo de trabajo</option>
                {grupos.map(g => <option key={g.nombre} value={g.nombre}>{g.nombre}</option>)}
                <option value={OTRO_GRUPO}>+ Otro equipo de trabajo…</option>
              </select>
            )}
          </Field>
        </div>

        <fieldset>
          <legend className="text-xs font-semibold text-brand-slate mb-1.5">Personas a cargo</legend>
          <div className="space-y-2">
            {form.personas.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_1fr_auto] gap-2">
                <input value={p.nombre} onChange={e => setPersona(i, 'nombre', e.target.value)} placeholder="Nombre"
                  aria-label={`Nombre de la persona ${i + 1}`} className={fieldClass} />
                <input type="email" value={p.correo} onChange={e => setPersona(i, 'correo', e.target.value)} placeholder="Correo (opcional)"
                  aria-label={`Correo de la persona ${i + 1}`} className={`${fieldClass} col-span-1 row-start-2 sm:row-start-auto`} />
                <button type="button" onClick={() => set('personas', form.personas.filter((_, j) => j !== i))}
                  disabled={form.personas.length === 1} aria-label={`Quitar persona ${i + 1}`}
                  className="w-11 h-11 raton:w-10 raton:h-10 self-center flex items-center justify-center rounded-xl text-brand-gray hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-30">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          {errors.personas && <span role="alert" className="text-xs text-rose-700 mt-1.5 block">{errors.personas}</span>}
          <div className="flex items-center justify-between gap-2 mt-1.5 flex-wrap">
            <Button type="button" variant="ghost" size="sm" className="flex items-center gap-1.5"
              onClick={() => set('personas', [...form.personas, { nombre: '', correo: '' }])}>
              <Plus size={13} /> Agregar persona
            </Button>
            <p className="text-xs text-brand-gray">Con el correo, la persona verá su puesto al entrar con Google.</p>
          </div>
        </fieldset>

        <Field label="Observaciones" hint="Lo que el puesto tiene sin Nº de inventario. Ej: Audífonos: SN 2448… - Smith">
          <textarea value={form.observaciones} onChange={e => set('observaciones', e.target.value)}
            className={`${fieldClass} h-16 resize-none`} />
        </Field>

        <FormActions error={error}>
          {puesto && onEliminar && (
            <Button variant="dangerGhost" type="button" onClick={onEliminar} disabled={busy} className="mr-auto flex items-center gap-1.5">
              <Trash2 size={14} aria-hidden="true" /> Eliminar puesto
            </Button>
          )}
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy}>{puesto ? 'Guardar cambios' : 'Crear y armar el puesto'}</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// Fila de un equipo candidato (selector de casilla).
const Candidato = ({ e, donde, onPick }) => {
  const Icon = CATEGORY_ICONS[e.categoria] ?? CATEGORY_ICONS.Otros;
  return (
    <li>
      <button type="button" onClick={() => onPick(e)}
        className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-brand-bg focus-visible:bg-brand-bg transition-colors">
        <Icon size={15} className="text-brand-gray flex-shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-brand-ink truncate">{e.nombre}</span>
          <span className="block text-xs text-brand-gray truncate">
            <span className="font-mono text-brand-slate">{e.numeroInventario || 'Sin Nº'}</span>{donde ? ` · ${donde}` : ''}
          </span>
        </span>
        <StatusDot status={e.estado} />
      </button>
    </li>
  );
};

// ── Agregar o reemplazar el equipo de una casilla ──
// Muestra primero los equipos disponibles de ese tipo (sin escribir nada).
// Traer uno que está en otro puesto avisa qué casilla queda vacía allá.
export const CasillaPickerModal = ({ isOpen, onClose, items, puestos, puesto, casilla, viejo, onConfirm }) => {
  const reemplazo = !!viejo;
  const [term, setTerm] = useState('');
  const [pestana, setPestana] = useState('disponibles');
  const [todos, setTodos] = useState(false);
  const [elegido, setElegido] = useState(null);
  const [estado, setEstado] = useState('Disponible');
  const [motivo, setMotivo] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef({ casilla, viejo });
  if (isOpen) ultimo.current = { casilla, viejo };
  const cas = ultimo.current.casilla;

  useEffect(() => {
    if (isOpen) { setTerm(''); setPestana('disponibles'); setTodos(false); setElegido(null); setEstado('Disponible'); setMotivo(''); reset(); }
  }, [isOpen, reset]);

  const { disponibles, enUso } = useMemo(
    () => candidatosParaCasilla(items, { casilla: cas, puestoId: puesto?.id, term, todos }),
    [items, cas, puesto, term, todos],
  );
  const puestoDe = (e) => puestos.find(p => p.id === e?.puestoId) ?? null;
  const origen = puestoDe(elegido);
  // ¿La casilla del puesto de origen queda vacía?
  const dejaVacio = origen && equiposDelPuesto(items, origen.id).filter(x => casillaDe(x) === casillaDe(elegido)).length === 1;
  const lista = pestana === 'disponibles' ? disponibles : enUso;
  const nombreCasilla = casillaEnFrase(cas);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!elegido) return;
    run(() => onConfirm(elegido, { estado, motivo }, origen),
      'No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()}
      title={reemplazo ? `Reemplazar ${nombreCasilla}` : `Agregar ${nombreCasilla} a ${puesto?.nombre ?? 'el puesto'}`}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {reemplazo && (
          <p className="text-sm text-brand-slate">
            Sale: <span className="font-semibold text-brand-ink">{etiquetaEquipo(ultimo.current.viejo)}</span>
          </p>
        )}

        {!elegido ? (
          <>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
              <input value={term} onChange={e => setTerm(e.target.value)} autoFocus placeholder="Filtrar por Nº, serial o nombre"
                aria-label="Filtrar equipos" className={`${fieldClass} pl-9`} />
            </div>
            <Segmentado label="Origen del equipo" valor={pestana} onChange={setPestana}
              opciones={[
                { value: 'disponibles', label: `Disponibles (${disponibles.length})` },
                { value: 'enUso', label: `En uso (${enUso.length})` },
              ]} />
            <p className="sr-only" aria-live="polite">{lista.length} equipos</p>
            <ul className="border border-brand-border rounded-xl divide-y divide-brand-border max-h-72 overflow-y-auto">
              {lista.length === 0 && (
                <li className="text-sm text-brand-gray text-center py-6 px-4">
                  {pestana === 'disponibles'
                    ? <>No hay equipos disponibles para esta casilla{term ? ' con ese dato' : ''}. Mira en “En uso”.</>
                    : 'Ningún equipo en uso coincide.'}
                </li>
              )}
              {lista.map(e => {
                const en = puestoDe(e);
                return <Candidato key={e.id} e={e} onPick={setElegido} donde={en ? `en ${en.nombre}` : e.estado === 'Disponible' ? '' : e.personaEncargada} />;
              })}
            </ul>
            <label className="flex items-center gap-2 min-h-11 raton:min-h-0 text-xs text-brand-slate cursor-pointer w-fit">
              <input type="checkbox" checked={todos} onChange={e => setTodos(e.target.checked)} className="w-4 h-4 rounded border-brand-border" />
              Mostrar equipos de otros tipos (si alguno está mal clasificado)
            </label>
          </>
        ) : (
          <div className="space-y-4 animate-reveal">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-bg">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-brand-ink truncate">{elegido.nombre}</p>
                <p className="text-xs text-brand-gray"><span className="font-mono text-brand-slate">{elegido.numeroInventario}</span> · {elegido.estado}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setElegido(null)}>Cambiar</Button>
            </div>
            {origen && (
              <p className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Sale de “{origen.nombre}”{dejaVacio ? <>: su casilla <b>{etiquetaCasilla(casillaDe(elegido))}</b> queda vacía</> : ''}. Queda registrado en las dos hojas.
                </span>
              </p>
            )}
            {reemplazo && (
              <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-4">
                <Field label="El que sale queda">
                  <select value={estado} onChange={e => setEstado(e.target.value)} className={fieldClass}>
                    {ESTADOS_SALIDA.map(s => <option key={s}>{s}</option>)}
                  </select>
                </Field>
                <Field label="Motivo">
                  <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: teclas pegadas" className={fieldClass} />
                </Field>
              </div>
            )}
          </div>
        )}

        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="primary" type="submit" disabled={busy || !elegido} className="flex items-center gap-2">
            {busy ? <Spinner size="sm" tone="dark" /> : reemplazo && <ArrowRight size={14} aria-hidden="true" />}
            {busy ? 'Guardando…' : reemplazo ? 'Reemplazar' : 'Agregar al puesto'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Trasladar un equipo a otro puesto (se inicia desde el origen) ──
// Buscador + lista de puestos (por equipo de trabajo) para elegir el destino. La usan
// Trasladar y Pasar a otro puesto.
const ListaPuestosDestino = ({ puestos, excluirId, onElegir }) => {
  const [term, setTerm] = useState('');
  const grupos = useMemo(() => {
    const candidatos = puestos.filter(p => p.id !== excluirId && coincide(term, camposPuesto(p)));
    return agruparPuestos(candidatos).flatMap(a => a.grupos.map(g => ({ ...g, area: a.area })));
  }, [puestos, excluirId, term]);
  return (
    <>
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
        <input value={term} onChange={e => setTerm(e.target.value)} autoFocus placeholder="Buscar puesto o persona"
          aria-label="Buscar puesto de destino" className={`${fieldClass} pl-9`} />
      </div>
      <div className="border border-brand-border rounded-xl max-h-72 overflow-y-auto">
        {grupos.length === 0 && <p className="text-sm text-brand-gray text-center py-6">Ningún puesto coincide.</p>}
        {grupos.map(g => (
          <div key={`${g.area}-${g.nombre}`}>
            <p className="sticky top-0 bg-brand-bg/95 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-brand-slate">{g.nombre} <span className="font-normal normal-case tracking-normal text-brand-gray">· {g.area}</span></p>
            <ul>
              {g.puestos.map(p => (
                <li key={p.id}>
                  <button type="button" onClick={() => onElegir(p)}
                    className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-brand-bg focus-visible:bg-brand-bg transition-colors">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-brand-ink leading-snug line-clamp-2 break-words">{p.nombre}</span>
                      <span className="flex items-center gap-1 text-xs text-brand-gray truncate">
                        <UsersIcon size={11} aria-hidden="true" />{(p.personas ?? []).map(x => x.nombre).join(', ') || 'Sin persona asignada'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
};

// Sin `origen` (equipo que no está en ningún puesto) sirve para asignarlo a uno.
export const TrasladarModal = ({ isOpen, onClose, equipo, origen, puestos, items, onConfirm }) => {
  const [destino, setDestino] = useState(null);
  const [motivo, setMotivo] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef({ equipo, origen });
  if (isOpen && equipo) ultimo.current = { equipo, origen };
  const eq = ultimo.current.equipo;
  const or = ultimo.current.origen;

  useEffect(() => { if (isOpen) { setDestino(null); setMotivo(''); reset(); } }, [isOpen, reset]);

  if (!eq) return null;
  const cas = casillaDe(eq);
  const yaHay = destino ? equiposDelPuesto(items, destino.id).filter(x => casillaDe(x) === cas) : [];

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!destino) return;
    run(() => onConfirm(destino, motivo), 'No se pudo guardar el cambio. Revisa tu conexión e inténtalo de nuevo.');
  };

  const Tarjeta = ({ titulo, puesto: p, tono, vacio = 'Elige un puesto' }) => (
    <div className={`min-w-0 flex-1 rounded-xl border p-3 ${tono}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gray">{titulo}</p>
      <p className="text-sm font-semibold text-brand-ink leading-snug line-clamp-2 break-words mt-0.5">{p?.nombre ?? vacio}{p?.archivado ? ' (archivado)' : ''}</p>
      {p && <p className="text-xs text-brand-gray truncate">{grupoDe(p).nombre}</p>}
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title={or ? 'Trasladar equipo' : 'Asignar a un puesto'}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-brand-bg">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-ink truncate">{eq.nombre}</p>
            <p className="text-xs text-brand-gray"><span className="font-mono text-brand-slate">{eq.numeroInventario}</span> · {etiquetaCasilla(cas)}</p>
          </div>
        </div>

        <div className="flex items-stretch gap-2">
          <Tarjeta titulo="Sale de" puesto={or} vacio="Sin puesto" tono="border-brand-border bg-white" />
          <MoveRight size={18} className="self-center text-brand-gray flex-shrink-0" aria-hidden="true" />
          <Tarjeta titulo="Llega a" puesto={destino} tono={destino ? 'border-brand-orange/50 bg-brand-orange/5' : 'border-dashed border-brand-border bg-white'} />
        </div>

        {!destino ? (
          <ListaPuestosDestino puestos={puestos} excluirId={or?.id} onElegir={setDestino} />
        ) : (
          <div className="space-y-4 animate-reveal">
            {yaHay.length > 0 && (
              <p className="text-xs text-brand-slate bg-brand-bg rounded-lg px-3 py-2">
                En “{destino.nombre}” ya hay {yaHay.length === 1 ? 'un' : yaHay.length} {casillaEnFrase(cas)}: {yaHay.map(x => x.numeroInventario || x.nombre).join(', ')}. Quedan los dos.
              </p>
            )}
            <div className="flex items-end gap-3 flex-wrap">
              {or && (
                <Field label="Motivo (opcional)" className="flex-1 min-w-[200px]">
                  <input value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus placeholder="Ej: cambio de turno, ingreso de personal" className={fieldClass} />
                </Field>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={() => setDestino(null)} className="mb-1">Cambiar destino</Button>
            </div>
          </div>
        )}

        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="primary" type="submit" disabled={busy || !destino} className="flex items-center gap-2">
            {busy ? <Spinner size="sm" tone="dark" /> : <MoveRight size={14} aria-hidden="true" />}
            {busy ? 'Guardando…' : or ? 'Trasladar' : 'Asignar'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Asignar varios equipos a un puesto ─────────
// `lista`: [{ item, puesto }] con su puesto actual. Los de baja y los que ya están ahí no se mueven.
export const AsignarVariosModal = ({ isOpen, onClose, lista = [], puestos, onConfirm }) => {
  const [destino, setDestino] = useState(null);
  const { busy, error, run, reset } = useAsyncAction();
  useEffect(() => { if (isOpen) { setDestino(null); reset(); } }, [isOpen, reset]);

  const deBaja = lista.filter(x => x.item.estado === 'De Baja').length;
  const mover = lista.filter(x => x.item.estado !== 'De Baja' && x.puesto?.id !== destino?.id);
  const yaEstan = lista.length - deBaja - mover.length;
  const deOtros = mover.filter(x => x.puesto).length;
  const s = (n) => (n === 1 ? '' : 's');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!destino || !mover.length) return;
    run(() => onConfirm(destino, mover), 'No se pudieron asignar los equipos. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} title={`Asignar ${lista.length} equipo${s(lista.length)} a un puesto`}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!destino ? <ListaPuestosDestino puestos={puestos} onElegir={setDestino} /> : (
          <div className="space-y-3 animate-reveal">
            <div className="flex items-center gap-3 rounded-xl border border-brand-orange/50 bg-brand-orange/5 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-brand-slate">Llegan a</p>
                <p className="text-sm font-semibold text-brand-ink break-words">{destino.nombre}</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setDestino(null)}>Cambiar</Button>
            </div>
            <ul className="text-sm text-brand-slate space-y-1 list-disc pl-5">
              {deOtros > 0 && <li>{deOtros} sale{deOtros === 1 ? '' : 'n'} de otro puesto; queda anotado en las dos hojas de vida.</li>}
              {yaEstan > 0 && <li>{yaEstan} ya {yaEstan === 1 ? 'está' : 'están'} en este puesto.</li>}
              {mover.length > 0 && <li>Los que están Disponibles pasan a En Uso, con “{destino.nombre}” como Encargado.</li>}
            </ul>
          </div>
        )}
        {/* Debajo de los destinos: en una pantalla baja, lo primero que se ve es a dónde van */}
        <ul aria-label="Equipos elegidos" className="max-h-40 overflow-y-auto rounded-xl border border-brand-border bg-brand-bg/60 divide-y divide-brand-border">
          {lista.map(({ item, puesto }) => (
            <li key={item.id} className="px-3.5 py-2">
              <span className="block text-sm font-medium text-brand-ink line-clamp-2 break-words">{item.nombre}</span>
              <span className="block text-xs text-brand-slate break-words">
                <span className="font-mono">{item.numeroInventario || 'Sin Nº'}</span> · {item.estado === 'De Baja' ? 'De Baja: no se asigna' : puesto ? `ahora en ${puesto.nombre}${puesto.archivado ? ' (archivado)' : ''}` : 'sin puesto'}
              </span>
            </li>
          ))}
        </ul>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy} disabled={!destino || !mover.length}>{destino ? `Asignar ${mover.length}` : 'Asignar'}</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Eliminar un puesto ─────────────────────────
// Dice qué pasa con sus equipos antes de confirmar. Se puede deshacer justo después.
export const EliminarPuestoModal = ({ isOpen, onClose, puesto, equipos = [], onConfirm, onArchivar }) => {
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef({ puesto, equipos });
  if (isOpen && puesto) ultimo.current = { puesto, equipos };
  const { puesto: p, equipos: eqs } = ultimo.current;
  useEffect(() => { if (isOpen) reset(); }, [isOpen, reset]);
  if (!p) return null;
  const enUso = eqs.filter(e => e.estado === 'En Uso').length;
  const handleSubmit = (e) => {
    e.preventDefault();
    run(() => onConfirm(), 'No se pudo eliminar el puesto. Revisa tu conexión e inténtalo de nuevo.');
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} title="Eliminar puesto" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-brand-ink">Se elimina <span className="font-semibold">“{p.nombre}”</span>.</p>
        <ul className="text-sm text-brand-slate space-y-1.5 list-disc pl-5">
          {eqs.length > 0 ? (
            <li>
              Sus {eqs.length} equipo{eqs.length === 1 ? '' : 's'} quedan sin puesto, con Encargado “Betrmedia”
              {enUso > 0 ? <>; {enUso === eqs.length ? 'todos pasan' : `${enUso} pasan`} de En Uso a <b>Disponible</b></> : ''}.
            </li>
          ) : <li>El puesto no tiene equipos.</li>}
          <li>Su hoja de vida deja de verse en la app: queda guardada, pero ya no se puede abrir ni descargar desde aquí.</li>
        </ul>
        {onArchivar && (
          <p className="text-sm text-brand-slate bg-brand-bg rounded-lg px-3 py-2.5">
            ¿Solo dejó de usarse? <button type="button" onClick={onArchivar} className="font-semibold text-brand-ember underline underline-offset-2">Archívalo</button>: conserva su hoja de vida completa y se puede descargar.
          </p>
        )}
        <p className="text-xs text-brand-gray">Justo después podrás deshacerlo desde el aviso.</p>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="danger" type="submit" disabled={busy} className="flex items-center gap-2">
            {busy ? <Spinner size="sm" tone="light" /> : <Trash2 size={14} aria-hidden="true" />}
            {busy ? 'Eliminando…' : 'Eliminar puesto'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Retirar un componente sin reemplazo ─────────
export const RetirarModal = ({ isOpen, onClose, equipo, onConfirm }) => {
  const [estado, setEstado] = useState('Disponible');
  const [motivo, setMotivo] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const [ultimo, setUltimo] = useState(equipo);
  useEffect(() => { if (equipo) setUltimo(equipo); }, [equipo]);
  useEffect(() => { if (isOpen) { setEstado('Disponible'); setMotivo(''); reset(); } }, [isOpen, reset]);

  const handleSubmit = (e) => {
    e.preventDefault();
    run(() => onConfirm({ estado, motivo }), 'No se pudo retirar el equipo. Revisa tu conexión e inténtalo de nuevo.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title="Retirar del puesto" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-brand-slate">Sale: <span className="font-semibold text-brand-ink">{etiquetaEquipo(ultimo)}</span></p>
        <Field label="Queda en el inventario como">
          <select value={estado} onChange={e => setEstado(e.target.value)} autoFocus className={fieldClass}>
            {ESTADOS_SALIDA.map(s => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Motivo">
          <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej: ya no se usa en el puesto" className={fieldClass} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy} variant="warning">Retirar</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Mantenimiento o novedad (lo mismo que el formato F-MAN) ──
// `aviso(tipo)` reemplaza el texto que explica a dónde va el registro (lo usa la ficha de un equipo).
const hayMasReciente = (e, iso) => !!iso && isoDeTimestamp(e?.ultimoMantenimiento) > iso;
const TIPOS_REGISTRO = ['preventivo', 'correctivo', 'novedad'];
export const EventoModal = ({ isOpen, onClose, onConfirm, tipoInicial = 'preventivo', principal, aviso }) => {
  const [tipo, setTipo] = useState(tipoInicial);
  const [fecha, setFecha] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [reporta, setReporta] = useState('');
  const [errors, setErrors] = useState({});
  const { busy, error, run, reset } = useAsyncAction();

  useEffect(() => {
    if (isOpen) { setTipo(tipoInicial); setFecha(hoyLocal()); setDescripcion(''); setReporta(''); setErrors({}); reset(); }
  }, [isOpen, tipoInicial, reset]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = {};
    if (!fecha) next.fecha = 'Elige la fecha.';
    else if (fecha > hoyLocal()) next.fecha = 'La fecha no puede ser futura.';
    if (!descripcion.trim()) next.descripcion = 'Describe qué se hizo o qué pasó.';
    setErrors(next);
    if (Object.keys(next).length) return;
    run(() => onConfirm({ tipo, fecha, descripcion, reporta }), 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
  };

  const placeholder = {
    preventivo: 'Ej: mantenimiento general, limpieza interna y cambio de pasta térmica',
    correctivo: 'Ej: cambio de disco duro por fallas constantes',
    novedad: 'Ej: solicita cambio de celular',
  }[tipo];

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!(descripcion.trim() || reporta.trim())} title="Registrar mantenimiento o novedad" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Segmentado label="Tipo de registro" valor={tipo} onChange={setTipo}
          opciones={TIPOS_REGISTRO.map(k => ({ value: k, label: TIPOS_EVENTO[k].label }))} />
        {aviso ? <p className="text-xs text-brand-gray -mt-1">{aviso(tipo)}</p> : (tipo === 'preventivo' || tipo === 'correctivo') && (
          <p className="text-xs text-brand-gray -mt-1">
            {principal
              ? <>Queda también en el historial de <span className="font-medium text-brand-slate">{etiquetaEquipo(principal)}</span>{tipo !== 'preventivo' ? '.' : hayMasReciente(principal, fecha) ? '. Su próximo mantenimiento no cambia: ya tiene uno más reciente.' : ' y actualiza su próximo mantenimiento.'}</>
              : 'El puesto no tiene CPU ni portátil: queda solo en la hoja de vida.'}
          </p>
        )}
        <Field label="Fecha" required error={errors.fecha}>
          <input type="date" value={fecha} max={hoyLocal()} onChange={e => { setFecha(e.target.value); setErrors(p => ({ ...p, fecha: '' })); }}
            aria-required="true" aria-invalid={!!errors.fecha} className={fieldClass} />
        </Field>
        <Field label={tipo === 'novedad' ? 'Novedad' : 'Descripción del mantenimiento'} required error={errors.descripcion}>
          <textarea value={descripcion} onChange={e => { setDescripcion(e.target.value); setErrors(p => ({ ...p, descripcion: '' })); }}
            placeholder={placeholder} autoFocus aria-required="true" aria-invalid={!!errors.descripcion}
            className={`${fieldClass} h-24 resize-none`} />
        </Field>
        {tipo === 'novedad' && (
          <Field label="Reporta">
            <input value={reporta} onChange={e => setReporta(e.target.value)} placeholder="Quién lo reportó" className={fieldClass} />
          </Field>
        )}
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy}>Guardar en la hoja de vida</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Registrar mantenimiento preventivo (un solo propósito) ──
// Se abre desde la franja de la hoja de vida y desde el tablero de Mantenimientos.
// Dice qué equipo es (puesto + Nº), trae los trabajos de siempre como botones y
// la nota es opcional: lo normal es fecha de hoy + un toque.
const TRABAJOS_PREVENTIVO = ['Limpieza interna', 'Cambio de pasta térmica', 'Actualizaciones', 'Revisión general'];
const descripcionMantenimiento = (trabajos, nota) => {
  const base = trabajos.length ? `${trabajos.join(', ')}.` : '';
  const extra = nota.trim();
  return [base, extra].filter(Boolean).join(' ') || 'Mantenimiento preventivo general.';
};

export const MantenimientoModal = ({ isOpen, onClose, onConfirm, equipo, ubicacion, proximaFecha, conPuesto = false, varios = null, fechaInicial = null }) => {
  const [fecha, setFecha] = useState('');
  const [trabajos, setTrabajos] = useState([]);
  const [nota, setNota] = useState('');
  const [fechaError, setFechaError] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  // Conserva el último equipo para que la salida animada tenga contenido
  const [ultimo, setUltimo] = useState(null);
  useEffect(() => { if (equipo) setUltimo({ equipo, ubicacion, proximaFecha, conPuesto, varios }); }, [equipo, ubicacion, proximaFecha, conPuesto, varios]);
  const ver = equipo ? { equipo, ubicacion, proximaFecha, conPuesto, varios } : ultimo;

  useEffect(() => {
    if (isOpen) { setFecha(fechaInicial ?? hoyLocal()); setTrabajos([]); setNota(''); setFechaError(''); reset(); }
  }, [isOpen, fechaInicial, reset]);

  const alternar = (t) => setTrabajos(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!fecha) { setFechaError('Elige la fecha del mantenimiento.'); return; }
    if (fecha > hoyLocal()) { setFechaError('La fecha no puede ser futura.'); return; }
    setFechaError('');
    run(() => onConfirm({ tipo: 'preventivo', fecha, descripcion: descripcionMantenimiento(trabajos, nota) }),
      'No se pudo registrar el mantenimiento. Revisa tu conexión e inténtalo de nuevo.');
  };

  const eq = ver?.equipo;
  const muchos = ver?.varios?.length > 1 ? ver.varios : null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!nota.trim() || trabajos.length > 0} title={muchos ? `Registrar ${muchos.length} mantenimientos` : 'Registrar mantenimiento'} size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {muchos && (
          <ul aria-label="Equipos elegidos" className="max-h-36 overflow-y-auto rounded-xl border border-brand-border bg-brand-bg/60 divide-y divide-brand-border">
            {muchos.map(({ item, ubic }) => (
              <li key={item.id} className="flex items-baseline justify-between gap-3 px-3.5 py-2">
                <span className="text-sm font-medium text-brand-ink truncate">{ubic.titulo}</span>
                <span className="text-xs font-mono text-brand-gray whitespace-nowrap">{item.numeroInventario}</span>
              </li>
            ))}
          </ul>
        )}
        {eq && !muchos && (
          <div className="flex items-center gap-3 rounded-xl border border-brand-border bg-brand-bg/60 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-brand-ink truncate">{ver.ubicacion || eq.nombre}</p>
              <p className="text-xs text-brand-gray truncate">
                {eq.categoria === 'Laptops' ? 'Portátil' : eq.categoria} · <span className="font-mono">{eq.numeroInventario}</span>
                {ver.proximaFecha && <> · tocaba el {formatFecha(ver.proximaFecha)}</>}
              </p>
            </div>
          </div>
        )}
        <Field label="Fecha del mantenimiento" required error={fechaError}>
          <input type="date" value={fecha} max={hoyLocal()} onChange={e => { setFecha(e.target.value); setFechaError(''); }}
            aria-required="true" aria-invalid={!!fechaError} className={fieldClass} />
        </Field>
        <fieldset>
          <legend className="text-xs font-semibold text-brand-slate mb-1.5">Qué se hizo <span className="font-normal text-brand-gray">(opcional)</span></legend>
          <div className="flex flex-wrap gap-2">
            {TRABAJOS_PREVENTIVO.map(t => {
              const activo = trabajos.includes(t);
              return (
                <button key={t} type="button" aria-pressed={activo} onClick={() => alternar(t)}
                  className={`h-11 raton:h-9 px-3 rounded-xl text-sm transition ${activo ? 'vidrio-tinta font-medium' : 'vidrio text-brand-slate hover:text-brand-ink'}`}>
                  {t}
                </button>
              );
            })}
          </div>
        </fieldset>
        <Field label="Nota (opcional)">
          <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2}
            placeholder="Ej: se cambió el ventilador del procesador" className={`${fieldClass} resize-none`} />
        </Field>
        {muchos && <p className="text-xs text-brand-gray">La misma fecha y los mismos trabajos quedan en la hoja de vida de cada equipo, y en la de su puesto si tiene.</p>}
        {eq && !muchos && (
          <p className="text-xs text-brand-gray">
            {ver.conPuesto ? 'Queda en la hoja de vida del puesto y en la de' : 'Queda en la hoja de vida de'} <span className="font-medium text-brand-slate">{etiquetaEquipo(eq)}</span>{hayMasReciente(eq, fecha) ? '. Su próximo mantenimiento no cambia: ya tiene uno más reciente.' : ', y actualiza su próximo mantenimiento.'}
          </p>
        )}
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy}>Registrar mantenimiento</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Archivar un puesto ─────────────────────────
// El "portátiles backup" de las hojas de Sheets: no se borra nada. La hoja queda completa
// en Archivados y los equipos se quedan dentro de ella como Disponibles.
export const ArchivarPuestoModal = ({ isOpen, onClose, puesto, equipos = [], onConfirm }) => {
  const [motivo, setMotivo] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef({ puesto, equipos });
  if (isOpen && puesto) ultimo.current = { puesto, equipos };
  const { puesto: p, equipos: eqs } = ultimo.current;
  useEffect(() => { if (isOpen) { setMotivo(''); reset(); } }, [isOpen, reset]);
  if (!p) return null;
  const handleSubmit = (e) => {
    e.preventDefault();
    run(() => onConfirm(motivo), 'No se pudo archivar el puesto. Revisa tu conexión e inténtalo de nuevo.');
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title="Archivar puesto" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-brand-ink">Se archiva <span className="font-semibold">“{p.nombre}”</span>: sale de la lista de puestos y queda en <b>Archivados</b>.</p>
        <ul className="text-sm text-brand-slate space-y-1.5 list-disc pl-5">
          <li>Su hoja de vida queda <b>completa</b> (historial, mantenimientos y componentes) y se puede descargar.</li>
          {eqs.length > 0 && <li>Sus {eqs.length} equipo{eqs.length === 1 ? '' : 's'} se quedan en esta hoja como Disponible{eqs.length === 1 ? '' : 's'} (backup) y no piden mantenimiento.</li>}
          <li>Para usarlo otra vez, el botón <b>Volver a usar</b> lo trae de regreso con todo su historial.</li>
        </ul>
        <p className="text-xs text-brand-gray bg-brand-bg rounded-lg px-3 py-2">
          ¿Algo de aquí se va a usar en otro puesto, o la persona pasa a otro equipo? Antes usa <b>Pasar a otro puesto</b>.
        </p>
        <Field label="Motivo (opcional)">
          <input value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus maxLength={200}
            placeholder="Ej: el portátil ya no se usa" className={fieldClass} />
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy} busyText="Archivando…">Archivar puesto</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};

// ── Pasar a otro puesto ────────────────────────
// La persona y lo que usaba pasan a la hoja del puesto nuevo; queda anotado en las dos hojas.
// Lo que no se pasa se queda en la hoja de origen, que (si se pide) se archiva.
const clavePersonaUI = (p) => String(p?.correo || p?.nombre || '').trim().toLowerCase();

const TarjetaPuesto = ({ titulo, puesto: p, tono }) => (
  <div className={`min-w-0 flex-1 rounded-xl border p-3 ${tono}`}>
    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gray">{titulo}</p>
    <p className="text-sm font-semibold text-brand-ink leading-snug line-clamp-2 break-words mt-0.5">{p?.nombre ?? 'Elige un puesto'}</p>
    {p && <p className="text-xs text-brand-gray truncate">{grupoDe(p).nombre}</p>}
  </div>
);

export const PasarPuestoModal = ({ isOpen, onClose, origen, equipos = [], puestos, onConfirm }) => {
  const [destino, setDestino] = useState(null);
  const [equiposSel, setEquiposSel] = useState(new Set());
  const [personasSel, setPersonasSel] = useState(new Set());
  const [archivar, setArchivar] = useState(true);
  const [motivo, setMotivo] = useState('');
  const { busy, error, run, reset } = useAsyncAction();
  const ultimo = useRef({ origen, equipos });
  if (isOpen && origen) ultimo.current = { origen, equipos };
  const { origen: or, equipos: eqs } = ultimo.current;
  const personas = useMemo(() => (or?.personas ?? []).filter(p => p.nombre || p.correo), [or]);

  // Al abrir: se va todo menos el computador (CPU o portátil), que se queda en backup
  useEffect(() => {
    if (!isOpen) return;
    setDestino(null); setMotivo(''); setArchivar(true); reset();
    setEquiposSel(new Set(eqs.filter(e => casillaDe(e) !== 'principal').map(e => e.id)));
    setPersonasSel(new Set(personas.map(clavePersonaUI)));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [isOpen]);

  if (!or) return null;
  const alternar = (set, setSet, clave) => setSet(prev => { const n = new Set(prev); if (n.has(clave)) n.delete(clave); else n.add(clave); return n; });
  const total = equiposSel.size + personasSel.size;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!destino || total === 0) return;
    run(() => onConfirm(destino, {
      equipos: eqs.filter(x => equiposSel.has(x.id)),
      personas: personas.filter(x => personasSel.has(clavePersonaUI(x))),
      restantes: eqs.filter(x => !equiposSel.has(x.id)),
      archivar, motivo,
    }), 'No se pudo pasar al otro puesto. Revisa tu conexión e inténtalo de nuevo.');
  };

  const Casilla = ({ checked, onChange, titulo, detalle, nota }) => (
    <label className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-brand-bg/60 transition-colors">
      <input type="checkbox" checked={checked} onChange={onChange} className="mt-1 w-4 h-4 rounded border-brand-border flex-shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-brand-ink truncate">{titulo}</span>
        {detalle && <span className="block text-xs text-brand-gray truncate">{detalle}</span>}
      </span>
      {nota && <span className="text-[11px] text-brand-gray whitespace-nowrap mt-0.5">{nota}</span>}
    </label>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!motivo.trim()} title="Pasar a otro puesto">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="flex items-stretch gap-2">
          <TarjetaPuesto titulo="Sale de" puesto={or} tono="border-brand-border bg-white" />
          <MoveRight size={18} className="self-center text-brand-gray flex-shrink-0" aria-hidden="true" />
          <TarjetaPuesto titulo="Pasa a" puesto={destino} tono={destino ? 'border-brand-orange/50 bg-brand-orange/5' : 'border-dashed border-brand-border bg-white'} />
        </div>

        {!destino ? (
          <>
            <p className="text-sm text-brand-slate">¿A qué puesto pasa? Es la hoja del portátil o equipo nuevo (si aún no existe, créalo primero en Nuevo puesto).</p>
            <ListaPuestosDestino puestos={puestos} excluirId={or.id} onElegir={setDestino} />
          </>
        ) : (
          <div className="space-y-4 animate-reveal">
            <div>
              <p className="text-xs font-semibold text-brand-slate mb-1.5">¿Qué se va con la persona?</p>
              <div className="border border-brand-border rounded-xl divide-y divide-brand-border max-h-64 overflow-y-auto">
                {personas.map(p => (
                  <Casilla key={clavePersonaUI(p)} checked={personasSel.has(clavePersonaUI(p))}
                    onChange={() => alternar(personasSel, setPersonasSel, clavePersonaUI(p))}
                    titulo={p.nombre || p.correo} detalle={p.nombre ? p.correo : ''} nota="Persona" />
                ))}
                {eqs.map(e => (
                  <Casilla key={e.id} checked={equiposSel.has(e.id)} onChange={() => alternar(equiposSel, setEquiposSel, e.id)}
                    titulo={e.nombre} detalle={`${e.numeroInventario || 'Sin Nº'} · ${etiquetaCasilla(casillaDe(e))}`}
                    nota={casillaDe(e) === 'principal' && !equiposSel.has(e.id) ? 'Se queda' : ''} />
                ))}
                {personas.length === 0 && eqs.length === 0 && <p className="text-sm text-brand-gray text-center py-5">Este puesto no tiene personas ni equipos.</p>}
              </div>
              <p className="text-xs text-brand-gray mt-1.5">El computador (CPU o portátil) viene sin marcar: se queda en esta hoja.</p>
            </div>

            <label className="flex items-start gap-2.5 text-sm text-brand-ink cursor-pointer">
              <input type="checkbox" checked={archivar} onChange={e => setArchivar(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-brand-border" />
              <span>
                Archivar “{or.nombre}” al terminar
                <span className="block text-xs text-brand-gray">Pasa a Archivados con su hoja completa; lo que no pases se queda en backup dentro de ella.</span>
              </span>
            </label>

            <div className="flex items-end gap-3 flex-wrap">
              <Field label="Motivo (opcional)" className="flex-1 min-w-[200px]">
                <input value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={200} placeholder="Ej: cambio de portátil" className={fieldClass} />
              </Field>
              <Button type="button" variant="ghost" size="sm" onClick={() => setDestino(null)} className="mb-1">Cambiar destino</Button>
            </div>
            <p className="text-xs text-brand-gray bg-brand-bg rounded-lg px-3 py-2">Queda anotado en las dos hojas de vida, la de “{or.nombre}” y la de “{destino.nombre}”.</p>
          </div>
        )}

        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <SaveButton busy={busy} busyText="Pasando…" disabled={!destino || total === 0}>Pasar a otro puesto</SaveButton>
        </FormActions>
      </form>
    </Modal>
  );
};
