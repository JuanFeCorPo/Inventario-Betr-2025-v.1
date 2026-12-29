// Reportar un problema (colaborador): ¿qué pasa? → ¿con qué equipo? → cuéntanos.
// `deOtro`: lo llena T.I. a nombre de otra persona (ver NuevoTicketModal): { personas, cargando, equiposDe }.
// `equipoInicial`: si se abre tocando un equipo de "Mi puesto", ya viene elegido.
import { useState, useEffect, useMemo, useRef } from 'react';
import { Search, Monitor, Wifi, AppWindow, KeyRound, Printer, HelpCircle } from 'lucide-react';
import { Modal, Button, BotonCancelar, Field, FormActions, Spinner } from '../ui';
import { fieldClass } from '../ui/fieldClasses';
import useAsyncAction from '../../hooks/useAsyncAction';
import { leerBorrador, guardarBorrador } from '../../hooks/useSinGuardar';
import useAdjuntos from '../../hooks/useAdjuntos';
import { teclasRadio, tabRadio } from '../../hooks/usePopover';
import { SelectorAdjuntos } from './AdjuntosUI';
import { CATEGORIAS_TICKET, ESTADOS_TICKET, URGENCIAS, haceCuanto, quienAtiende, ticketRepetido, validarTicket } from '../../utils/tickets';
import { CASILLAS, casillaDe } from '../../utils/puestos';
import { coincide } from '../../utils/texto';
import { iconoCasilla } from '../puestos/casillaIcons';

const ICONOS = { equipo: Monitor, internet: Wifi, software: AppWindow, cuentas: KeyRound, impresora: Printer, otro: HelpCircle };

const ElegirPersona = ({ personas, cargando, onElegir, error }) => {
  const [term, setTerm] = useState('');
  const lista = useMemo(() => personas.filter(p => coincide(term, [p.nombre, p.email, ...p.puestos.map(x => x.nombre)])), [personas, term]);
  return (
    <div>
      <Field label="¿Quién lo pide?" required error={error}>
        <span className="relative block">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
          <input value={term} onChange={e => setTerm(e.target.value)} autoFocus autoComplete="off" placeholder="Buscar persona o puesto" aria-invalid={!!error} className={`${fieldClass} pl-9`} />
        </span>
      </Field>
      <ul aria-label="Personas" className="mt-2 border border-brand-border rounded-xl divide-y divide-brand-border max-h-60 overflow-y-auto">
        {lista.length === 0 && <li className="text-sm text-brand-gray text-center py-6 px-4">{cargando ? 'Cargando personas…' : 'Nadie coincide. Agrega la persona a su puesto y vuelve a intentarlo.'}</li>}
        {lista.map(p => (
          <li key={p.clave}>
            <button type="button" onClick={() => onElegir(p)} className="w-full px-3 py-2.5 text-left hover:bg-brand-bg focus-visible:bg-brand-bg transition-colors">
              <span className="block text-sm text-brand-ink break-words">{p.nombre || p.email}</span>
              <span className="block text-xs text-brand-gray break-words">{p.puestos.map(x => x.nombre).join(', ') || (p.nombre ? p.email : 'Sin puesto')}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

// El reporte a medio escribir del colaborador: si la página se recarga, vuelve a abrirse con lo que llevaba.
const CLAVE = 'reporte';
const reporteGuardado = () => { try { return JSON.parse(leerBorrador(CLAVE)); } catch { return null; } };
export const hayReporteSinEnviar = () => !!reporteGuardado();

const ReportarModal = ({ isOpen, onClose, puestos: misPuestos = [], equipos: susEquipos = {}, onEnviar, equipoInicial = null, deOtro = null, tickets = [], onVerTicket }) => {
  const [persona, setPersona] = useState(null);
  const [tomar, setTomar] = useState(true);
  const puestos = deOtro ? persona?.puestos ?? [] : misPuestos;
  const equipos = deOtro ? deOtro.equiposDe(puestos) : susEquipos;
  const [categoria, setCategoria] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [puestoId, setPuestoId] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [urgencia, setUrgencia] = useState('normal');
  const [errores, setErrores] = useState({});
  const { busy, error, run, reset } = useAsyncAction();
  const adj = useAdjuntos();
  const limpiarAdj = adj.limpiar;
  const listaRef = useRef(null);
  const [recuperado, setRecuperado] = useState(false);
  const conBorrador = !deOtro;

  useEffect(() => {
    if (isOpen) {
      const g = conBorrador ? reporteGuardado() : null;
      setRecuperado(!!g);
      setPersona(null); setTomar(true);
      setCategoria(g?.categoria ?? (equipoInicial ? 'equipo' : '')); setEquipoId(g?.equipoId ?? equipoInicial ?? ''); setPuestoId(g?.puestoId ?? '');
      setDescripcion(g?.descripcion ?? ''); setUrgencia(g?.urgencia ?? 'normal'); setErrores({}); reset(); limpiarAdj();
    }
  }, [isOpen, equipoInicial, conBorrador, reset, limpiarAdj]);

  // Se conserva mientras la ventana está abierta; al enviarlo o descartarlo se borra
  useEffect(() => {
    if (!conBorrador) return;
    if (!isOpen) guardarBorrador(CLAVE, '');
    else if (descripcion.trim()) guardarBorrador(CLAVE, JSON.stringify({ categoria, equipoId, puestoId, descripcion, urgencia }));
  }, [conBorrador, isOpen, categoria, equipoId, puestoId, descripcion, urgencia]);

  // Si vino con el equipo elegido, la lista baja hasta él (puede estar al final)
  useEffect(() => {
    if (!isOpen || !equipoInicial) return undefined;
    const id = setTimeout(() => listaRef.current?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' }), 60);
    return () => clearTimeout(id);
  }, [isOpen, equipoInicial]);

  const misEquipos = puestos.flatMap(p => (equipos[p.id] ?? []).map(e => ({ ...e, puesto: p })))
    .sort((a, b) => CASILLAS.findIndex(c => c.key === casillaDe(a)) - CASILLAS.findIndex(c => c.key === casillaDe(b)));
  const sinPuesto = puestos.length === 0;
  // Con más de un puesto se pregunta en cuál: el ticket queda en su hoja de vida
  const variosPuestos = puestos.length > 1;
  const puestoElegido = puestos.find(p => p.id === puestoId) ?? null;
  const elegido = misEquipos.find(e => e.id === equipoId);
  const repetido = categoria === 'equipo' ? ticketRepetido(tickets, equipoId) : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const err = validarTicket({ categoria, equipoId: elegido?.id, descripcion, persona, deOtro: !!deOtro, faltaPuesto: variosPuestos && !puestoElegido });
    setErrores(err);
    if (Object.keys(err).length) return;
    run(() => onEnviar({ categoria, puesto: elegido?.puesto ?? (variosPuestos ? puestoElegido : puestos[0]) ?? null, equipo: elegido ?? null, descripcion, urgencia, archivos: adj.archivos }, { persona, tomar }),
      'No se pudo enviar el ticket. Revisa tu conexión e inténtalo de nuevo.');
  };

  const placeholder = {
    equipo: 'Ej: el mouse se congela y a veces no responde.',
    internet: 'Ej: desde esta mañana no carga ninguna página.',
    software: 'Ej: Photoshop se cierra cuando abro archivos grandes.',
    cuentas: 'Ej: no puedo entrar a mi correo, dice contraseña incorrecta.',
    impresora: 'Ej: la impresora de la oficina no imprime.',
    otro: deOtro ? 'Escribe qué pasa.' : 'Cuéntanos qué pasa.',
  }[categoria] ?? '';
  const listo = !!categoria && (!deOtro || !!persona);
  const sinCuenta = persona && !persona.uid;

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!descripcion.trim() || adj.archivos.length > 0} title={deOtro ? 'Nuevo ticket' : 'Reportar un problema'}>
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {recuperado && <p role="status" className="text-sm text-brand-slate bg-brand-bg rounded-xl px-3.5 py-3">Aquí está lo que habías escrito. Si tenías archivos, agrégalos otra vez.</p>}
        {deOtro && (persona ? (
          <div className="flex items-center gap-3 rounded-xl border border-brand-border bg-brand-bg/60 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-brand-slate">Lo pide</p>
              <p className="text-sm font-semibold text-brand-ink break-words">{persona.nombre || persona.email}</p>
              <p className="text-xs text-brand-slate break-words">{puestos.map(p => p.nombre).join(', ') || 'Sin puesto asignado'}</p>
              {sinCuenta && <p className="text-xs text-amber-800 mt-1">Aún no ha entrado a la app: el ticket lo verá solo T.I.</p>}
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => { setPersona(null); setEquipoId(''); setPuestoId(''); if (categoria === 'equipo') setCategoria(''); }}>Cambiar</Button>
          </div>
        ) : (
          <ElegirPersona personas={deOtro.personas} cargando={deOtro.cargando} error={errores.persona} onElegir={(p) => { setPersona(p); setErrores({}); }} />
        ))}
        {(!deOtro || persona) && <fieldset>
          <legend className="text-xs font-semibold text-brand-slate mb-2">¿Con qué es el problema?</legend>
          <div role="radiogroup" aria-label="Tipo de problema" onKeyDown={teclasRadio} className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(CATEGORIAS_TICKET).filter(([k]) => k !== 'equipo' || !sinPuesto).map(([k, c], i) => {
              const Icon = ICONOS[k];
              const activo = categoria === k;
              return (
                <button key={k} type="button" role="radio" aria-checked={activo} tabIndex={tabRadio(activo, !!categoria, i)}
                  onClick={() => { setCategoria(k); setErrores(p => ({ ...p, categoria: '' })); if (k !== 'equipo') setEquipoId(''); }}
                  className={`flex items-center gap-2.5 px-3 py-3 rounded-xl border text-left text-sm font-medium transition ${activo ? 'border-brand-ink bg-brand-ink text-white' : 'vidrio text-brand-ink'}`}>
                  <Icon size={17} className={`flex-shrink-0 ${activo ? 'text-white' : 'text-brand-slate'}`} aria-hidden="true" />
                  <span className="leading-tight">{k === 'equipo' && deOtro ? 'Un equipo de su puesto' : c.label}</span>
                </button>
              );
            })}
          </div>
          {errores.categoria && <p role="alert" className="text-xs text-rose-700 mt-1.5">{errores.categoria}</p>}
        </fieldset>}

        {categoria === 'equipo' && (
          <fieldset className="animate-reveal">
            <legend className="text-xs font-semibold text-brand-slate mb-2">¿Cuál equipo?</legend>
            <ul ref={listaRef} role="radiogroup" aria-label="Equipo" onKeyDown={teclasRadio} className="border border-brand-border rounded-xl divide-y divide-brand-border max-h-60 overflow-y-auto">
              {misEquipos.length === 0 && <li className="text-sm text-brand-gray text-center py-6 px-4">No hay equipos en este puesto. Elige otro tipo de problema.</li>}
              {misEquipos.map((e, i) => {
                const Icon = iconoCasilla(casillaDe(e), [e]);
                const activo = equipoId === e.id;
                return (
                  <li key={e.id}>
                    <button type="button" role="radio" aria-checked={activo} tabIndex={tabRadio(activo, !!equipoId, i)} onClick={() => { setEquipoId(e.id); setErrores(p => ({ ...p, equipoId: '' })); }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition ${activo ? 'bg-brand-orange/10' : 'hover:bg-brand-bg'}`}>
                      <Icon size={16} className="text-brand-slate flex-shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-brand-ink leading-snug line-clamp-2 break-words">{e.nombre}</span>
                        <span className="block text-xs text-brand-gray"><span className="font-mono">{e.numeroInventario}</span>{variosPuestos ? ` · ${e.puesto.nombre}` : ''}</span>
                      </span>
                      <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${activo ? 'border-brand-ember bg-brand-orange' : 'border-brand-border'}`} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {errores.equipoId && <p role="alert" className="text-xs text-rose-700 mt-1.5">{errores.equipoId}</p>}
            <p className="text-xs text-brand-gray mt-1.5">El número de inventario está en el sticker del equipo.</p>
          </fieldset>
        )}

        {repetido && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 animate-reveal">
            <div className="min-w-0 flex-1 basis-56 text-sm text-amber-900">
              <p className="font-semibold">Este equipo ya tiene un ticket abierto</p>
              <p className="line-clamp-2 break-words">{repetido.descripcion}</p>
              <p className="text-xs">{ESTADOS_TICKET[repetido.estado]?.label}{quienAtiende(repetido) ? ` con ${quienAtiende(repetido)}` : ''} · {haceCuanto(repetido.creadoAt)}</p>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => onVerTicket(repetido.id)}>Abrir ese ticket</Button>
            <p className="w-full text-xs text-amber-900">Si es lo mismo, agrégalo allá. Si es otro problema, sigue aquí.</p>
          </div>
        )}

        {listo && variosPuestos && categoria !== 'equipo' && (
          <fieldset className="animate-reveal">
            <legend className="text-xs font-semibold text-brand-slate mb-2">¿En cuál puesto?</legend>
            <div role="radiogroup" aria-label="Puesto" onKeyDown={teclasRadio} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {puestos.map((p, i) => (
                <button key={p.id} type="button" role="radio" aria-checked={puestoId === p.id} tabIndex={tabRadio(puestoId === p.id, !!puestoId, i)}
                  onClick={() => { setPuestoId(p.id); setErrores(x => ({ ...x, puesto: '' })); }}
                  className={`min-h-11 px-3 py-2.5 rounded-xl border text-left text-sm font-medium break-words transition ${puestoId === p.id ? 'border-brand-ink bg-brand-ink text-white' : 'vidrio text-brand-ink'}`}>
                  {p.nombre}
                </button>
              ))}
            </div>
            {errores.puesto && <p role="alert" className="text-xs text-rose-700 mt-1.5">{errores.puesto}</p>}
          </fieldset>
        )}

        {listo && (
          <div className="space-y-4 animate-reveal">
            <Field label={deOtro ? '¿Qué pasa?' : 'Cuéntanos qué pasa'} required error={errores.descripcion}>
              <textarea value={descripcion} onChange={e => { setDescripcion(e.target.value); if (conBorrador && !e.target.value.trim()) guardarBorrador(CLAVE, ''); setErrores(p => ({ ...p, descripcion: '' })); }}
                placeholder={placeholder} autoFocus={!!equipoInicial} maxLength={2000} aria-invalid={!!errores.descripcion}
                className={`${fieldClass} h-28 resize-none`} />
            </Field>
            <SelectorAdjuntos adj={adj} disabled={busy} />
            <fieldset>
              <legend className="text-xs font-semibold text-brand-slate mb-1.5">{deOtro ? '¿Puede seguir trabajando?' : '¿Puedes seguir trabajando?'}</legend>
              <div role="radiogroup" aria-label="Urgencia" onKeyDown={teclasRadio} className="grid grid-cols-2 gap-1 p-1 vidrio rounded-xl">
                {Object.entries(URGENCIAS).map(([k, u]) => (
                  <button key={k} type="button" role="radio" aria-checked={urgencia === k} tabIndex={tabRadio(urgencia === k)} onClick={() => setUrgencia(k)}
                    className={`h-11 raton:h-9 rounded-lg text-sm font-medium transition ${urgencia === k ? (k === 'bloquea' ? 'bg-rose-600 text-white shadow-card' : 'bg-white text-brand-ink shadow-card') : 'text-brand-slate hover:text-brand-ink'}`}>
                    {deOtro ? (k === 'normal' ? 'Sí, puede' : 'No puede') : k === 'normal' ? 'Sí, puedo' : u.label}
                  </button>
                ))}
              </div>
            </fieldset>
            {deOtro && (
              <label className="flex items-center gap-2.5 min-h-11 raton:min-h-0 text-sm text-brand-ink cursor-pointer">
                <input type="checkbox" checked={tomar} onChange={e => setTomar(e.target.checked)} className="w-4 h-4 rounded border-brand-border" />
                Lo atiendo yo (queda en proceso)
              </label>
            )}
          </div>
        )}

        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button type="submit" disabled={busy || adj.procesando || !listo} className="flex items-center gap-2">
            {busy && <Spinner size="sm" tone="dark" />}
            {deOtro ? (busy ? 'Creando…' : 'Crear ticket') : busy ? 'Enviando…' : 'Enviar a T.I.'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

export default ReportarModal;
