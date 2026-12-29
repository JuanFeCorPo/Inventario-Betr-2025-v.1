// ─────────────────────────────────────────────
//  Solicitudes de soporte (bandeja de T.I.).
//  Lista a la izquierda (abiertas primero, las que impiden trabajar arriba) y
//  el detalle a la derecha: conversación, tomar, responder y resolver.
//  Al resolver, queda en la hoja de vida del puesto (Novedad + Correctivo).
// ─────────────────────────────────────────────

import { Fragment, useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ArrowLeft, Plus, Wrench, Search, Loader2, Inbox, AlertOctagon, CheckCircle2, RotateCcw, Hand, X, UserRoundCheck } from 'lucide-react';
import { Button, Field, Spinner, StatusDot } from '../components/ui';
import { fieldClass } from '../components/ui/fieldClasses';
import useAsyncAction from '../hooks/useAsyncAction';
import useToast from '../hooks/useToast';
import { useBorrador } from '../hooks/useSinGuardar';
import useUsuarios from '../hooks/useUsuarios';
import usePuestos from '../hooks/usePuestos';
import { useTicketsTI, useEquipoDelTicket, leerAdjunto } from '../hooks/useTickets';
import { esMio, meLoAsignaron, sinQuienAtienda, personasQueAtienden, vuelveDeMantenimiento, salioDelPuesto, estadoAlResolver, tituloTicket, ordenarTickets, haceCuanto, estaAbierto, pendientesTI, URGENCIAS, CATEGORIAS_TICKET } from '../utils/tickets';
import { formatFechaHora } from '../utils/format';
import { coincide, camposTicket } from '../utils/buscar';
import { teclasRadio, tabRadio } from '../hooks/usePopover';
import { EstadoTicket, Conversacion, CampoMensaje, PuntoNuevo } from '../components/tickets/TicketUI';
import NuevoTicketModal from '../components/tickets/NuevoTicketModal';
import Reasignar from '../components/tickets/Reasignar';

const FILTROS = [['abiertos', 'Abiertos'], ['mios', 'Míos'], ['resueltos', 'Resueltos'], ['todos', 'Todos']];
const ESTADOS_FINALES = ['En Uso', 'Disponible', 'Fuera de Servicio'];

const Fila = ({ t, uid, usuarios, activa, onClick }) => (
  <li>
    <button type="button" onClick={onClick} aria-current={activa ? 'true' : undefined}
      className={`w-full flex items-start gap-3 px-4 py-3 text-left transition-colors ${activa ? 'bg-brand-orange/10' : 'hover:bg-brand-bg/70'}`}>
      <span className="pt-1.5 w-2 flex-shrink-0">{pendientesTI([t], uid, usuarios).length > 0 && <PuntoNuevo label="Pide atención" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start gap-1.5">
          {t.urgencia === 'bloquea' && estaAbierto(t) && <AlertOctagon size={13} className="mt-1 text-rose-600 flex-shrink-0" aria-label="No puede trabajar" />}
          <span className="text-sm font-semibold text-brand-ink leading-snug line-clamp-2 break-words min-w-0">{tituloTicket(t)}</span>
        </span>
        <span className="block text-xs text-brand-slate line-clamp-2 break-words">{t.creadoPor?.nombre || t.creadoPor?.email}{t.puestoNombre ? ` · ${t.puestoNombre}` : ''}</span>
        <span className="block text-xs text-brand-gray truncate">{t.descripcion}</span>
        {meLoAsignaron(t, uid) && <span className="block text-xs font-semibold text-brand-ember">Te lo asignaron</span>}
        {sinQuienAtienda(t, usuarios) && <span className="block text-xs font-semibold text-rose-700">Sin quien lo atienda: {t.tomadoPor} ya no atiende tickets</span>}
      </span>
      <span className="flex flex-col items-end gap-1 flex-shrink-0">
        <EstadoTicket estado={t.estado} />
        <span className="text-[11px] text-brand-gray whitespace-nowrap">{haceCuanto(t.creadoAt)}</span>
      </span>
    </button>
  </li>
);

const Dato = ({ label, className = '', children }) => (
  <div className={`min-w-0 ${className}`}>
    <dt className="text-xs text-brand-gray">{label}</dt>
    <dd className="text-sm text-brand-ink mt-0.5 [overflow-wrap:anywhere]">{children || '—'}</dd>
  </div>
);

// Acciones según el estado: tomar, resolver, reabrir. Va con key={t.id}: cada ticket tiene lo suyo,
// y una solución a medio escribir sigue ahí al volver a él.
// `equipo`: cómo está hoy (ver useEquipoDelTicket). `sinPuesto`: el puesto del ticket se eliminó. `admins`: las cuentas, o null mientras cargan.
const Acciones = ({ t, user, equipo, sinPuesto, admins, acciones, onAviso }) => {
  const [mantenimiento, setMantenimiento] = useState(false);
  const [solucion, setSolucion] = useBorrador(`solucion:${t.id}`, '');
  const [pasando, setPasando] = useState(false);
  const botonPasar = useRef(null);
  const cerrarPasar = () => { setPasando(false); requestAnimationFrame(() => botonPasar.current?.focus()); };
  const [resolviendo, setResolviendo] = useState(!!solucion && estaAbierto(t));
  const [registrar, setRegistrar] = useState(true);
  const [estadoFinal, setEstadoFinal] = useState(null); // null: el que se propone
  const [errorSol, setErrorSol] = useState('');
  const campoSol = useRef(null);
  const conHoja = !!t.puestoId && !sinPuesto;
  const { busy, error, run } = useAsyncAction();

  if (t.estado === 'resuelto') {
    return (
      <Button variant="secondary" size="sm" disabled={busy} className="flex items-center gap-1.5"
        onClick={() => run(async () => { await acciones.reabrir(t); onAviso('Ticket reabierto'); }, 'No se pudo reabrir.')}>
        <RotateCcw size={13} /> Reabrir
      </Button>
    );
  }

  const deBaja = equipo?.estado === 'De Baja';
  const puedeMantenimiento = !!equipo && !deBaja && equipo.estado !== 'En Mantenimiento';
  const vuelve = vuelveDeMantenimiento(t, equipo);
  const nombreEquipo = t.equipoNombre || 'El equipo';
  const candidatos = admins && personasQueAtienden(admins, t);
  // Sin tomar y sin nadie más, asignar sobra: está «Tomar ticket»
  const sePuedePasar = !!candidatos?.some(p => t.estado === 'en_proceso' || p.uid !== user.uid);

  const resolver = (e) => {
    e.preventDefault();
    if (solucion.trim().length < 3) { setErrorSol('Escribe qué se hizo para solucionarlo.'); campoSol.current?.focus(); return; }
    run(async () => {
      await acciones.resolver(t, { solucion, registrarEnHoja: registrar && conHoja, estadoEquipo: vuelve ? estadoFinal : null });
      setResolviendo(false); setSolucion('');
      onAviso(registrar && conHoja ? `Ticket resuelto y registrado en la hoja de vida de ${t.puestoNombre}` : 'Ticket resuelto');
    }, 'No se pudo resolver. Revisa tu conexión e inténtalo de nuevo.');
  };

  if (pasando && !resolviendo) {
    return <Reasignar user={user} t={t} personas={candidatos ?? []} onCancelar={cerrarPasar}
      onPasar={async (persona) => { await acciones.reasignar(t, persona); cerrarPasar(); onAviso(persona.uid === user.uid ? 'Ahora atiendes este ticket' : `${persona.nombre} atiende ahora este ticket. Le avisamos`); }} />;
  }

  return (
    <div className={resolviendo ? 'space-y-3' : 'flex items-center gap-x-3 gap-y-2 flex-wrap'}>
      {t.estado === 'recibido' && !resolviendo && (
        <div className="contents">
          <Button size="sm" disabled={busy} className="flex items-center gap-1.5"
            onClick={() => run(async () => { await acciones.tomar(t, { mantenimiento }); onAviso('Ticket en proceso'); }, 'No se pudo tomar el ticket.')}>
            {busy ? <Spinner size="sm" tone="dark" /> : <Hand size={14} />} Tomar ticket
          </Button>
          {puedeMantenimiento && (
            <label className="flex items-center gap-2 min-h-11 raton:min-h-0 text-xs text-brand-slate cursor-pointer">
              <input type="checkbox" checked={mantenimiento} onChange={e => setMantenimiento(e.target.checked)} className="w-4 h-4 rounded border-brand-border" />
              Enviar {t.equipoNombre || 'el equipo'} a mantenimiento
            </label>
          )}
        </div>
      )}

      {!resolviendo ? (<>
        <Button variant={t.estado === 'en_proceso' ? 'primary' : 'secondary'} size="sm" className="flex items-center gap-1.5" onClick={() => setResolviendo(true)}>
          <CheckCircle2 size={14} /> Resolver
        </Button>
        {t.estado === 'en_proceso' && puedeMantenimiento && (
          <Button variant="secondary" size="sm" disabled={busy} className="flex items-center gap-1.5"
            onClick={() => run(async () => { await acciones.aMantenimiento(t); onAviso(`${nombreEquipo} quedó en mantenimiento`); }, 'No se pudo enviar a mantenimiento.')}>
            <Wrench size={13} aria-hidden="true" /> Enviar equipo a mantenimiento
          </Button>
        )}
        {sePuedePasar && (
          <Button ref={botonPasar} variant="secondary" size="sm" disabled={busy} className="flex items-center gap-1.5" onClick={() => setPasando(true)}>
            <UserRoundCheck size={13} aria-hidden="true" /> {t.estado === 'recibido' ? 'Asignar a otra persona' : 'Cambiar quién lo atiende'}
          </Button>
        )}
      </>) : (
        <form onSubmit={resolver} noValidate className="space-y-3 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 animate-reveal">
          <Field label="¿Qué se hizo?" required error={errorSol} hint={`${t.creadoPor?.nombre?.split(' ')[0] || 'La persona'} lo recibe como respuesta.`}>
            <textarea ref={campoSol} value={solucion} onChange={e => { setSolucion(e.target.value); setErrorSol(''); }} autoFocus aria-invalid={!!errorSol}
              placeholder="Ej: se cambió el mouse por el BM-INV-0538 y quedó funcionando." className={`${fieldClass} h-20 resize-none bg-white`} />
          </Field>
          {sinPuesto && <p className="text-xs text-brand-slate">{t.puestoNombre} ya no existe{equipo ? `: el arreglo queda en la ficha de ${nombreEquipo}` : ''}.</p>}
          {conHoja && (
            <label className="flex items-start gap-2 min-h-11 py-3 raton:min-h-0 raton:py-0 text-xs text-brand-slate cursor-pointer">
              <input type="checkbox" checked={registrar} onChange={e => setRegistrar(e.target.checked)} className="mt-0.5 w-4 h-4 rounded border-brand-border" />
              <span>Registrar en la hoja de vida de <b>{t.puestoNombre}</b> (el reporte como Novedad y esto como Correctivo){!registrar && equipo && <span className="block mt-0.5 text-brand-ink">Sin marcar, el arreglo queda solo en la ficha de {nombreEquipo}.</span>}</span>
            </label>
          )}
          {deBaja && <p className="text-xs text-brand-slate">{nombreEquipo} está dado de baja y así sigue: resolver el ticket no lo cambia.</p>}
          {vuelve && (
            <Field label={`${nombreEquipo} queda`} hint={salioDelPuesto(t, equipo) ? `Ya no está en ${t.puestoNombre}.` : undefined}>
              <select value={estadoFinal ?? estadoAlResolver(t, equipo)} onChange={e => setEstadoFinal(e.target.value)} className={`${fieldClass} bg-white`}>
                {ESTADOS_FINALES.map(s => <option key={s}>{s}</option>)}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setResolviendo(false)} disabled={busy}>Cancelar</Button>
            <Button type="submit" size="sm" disabled={busy} className="flex items-center gap-1.5">
              {busy ? <Spinner size="sm" tone="dark" /> : <CheckCircle2 size={14} />} Marcar como resuelto
            </Button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="w-full text-xs text-rose-700">{error}</p>}
    </div>
  );
};

const Detalle = ({ t, user, equipo, sinPuesto, admins, isAdmin, acciones, onCerrar, onAviso, onVerPuesto, cargarAdjunto }) => (
  <article className="bg-white border border-brand-border rounded-2xl shadow-card">
    <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-brand-border">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <EstadoTicket estado={t.estado} />
          <span className="text-xs text-brand-gray font-mono">{t.codigo}</span>
          {t.urgencia === 'bloquea' && estaAbierto(t) && <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700"><AlertOctagon size={12} aria-hidden="true" /> No puede trabajar</span>}
        </div>
        <h2 className="text-lg font-bold text-brand-ink leading-tight break-words">{tituloTicket(t)}</h2>
      </div>
      <button type="button" onClick={onCerrar} aria-label="Cerrar detalle" className="lg:hidden w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-lg vidrio text-brand-gray hover:text-brand-ink">
        <X size={16} />
      </button>
    </header>
    <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-3 px-5 py-4 border-b border-brand-border">
      <Dato label="Reporta" className="col-span-2 sm:col-span-1 lg:col-span-2 xl:col-span-1">
        {t.creadoPor?.nombre}
        {/* El correo solo se parte antes de la @ */}
        <span className="block text-xs text-brand-gray">{(t.creadoPor?.email ?? '').split('@').map((x, i) => (i ? <Fragment key={i}><wbr />@{x}</Fragment> : x))}</span>
      </Dato>
      {t.registradoPor && <Dato label="Registrado por">{t.registradoPor}</Dato>}
      <Dato label="Puesto">
        {t.puestoNombre}
        {sinPuesto && <span className="block text-xs text-brand-gray">Ya no existe</span>}
        {t.puestoId && !sinPuesto && onVerPuesto && (
          <button type="button" onClick={() => onVerPuesto(t.puestoId)}
            className="block min-h-11 raton:min-h-0 raton:py-1 text-xs font-medium text-brand-ember underline underline-offset-2 decoration-brand-ember/40 hover:decoration-brand-ember">
            Ver hoja de vida
          </button>
        )}
      </Dato>
      <Dato label="Tipo">{CATEGORIAS_TICKET[t.categoria]?.corto}{t.equipoCodigo ? <span className="block text-xs font-mono text-brand-gray">{t.equipoCodigo}</span> : null}</Dato>
      {t.equipoId && equipo !== undefined && (
        <Dato label="Equipo hoy">{equipo ? <StatusDot status={equipo.estado} /> : 'Ya no está en el inventario'}</Dato>
      )}
      <Dato label="Recibido">{(formatFechaHora(t.creadoAt?.toDate?.()) || '').replace(/\s([ap]\.)\s?(m\.)/, '\u00a0$1\u00a0$2')}</Dato>
      <Dato label="Urgencia">{URGENCIAS[t.urgencia]?.label}</Dato>
      <Dato label={t.estado === 'resuelto' ? 'Resuelto por' : 'Lo atiende'}>{t.estado === 'resuelto' ? t.resueltoPor : t.tomadoPor}{sinQuienAtienda(t, admins) && <span className="block text-xs font-medium text-rose-700">Ya no atiende tickets</span>}</Dato>
    </dl>
    {isAdmin && <div className="px-5 py-3 border-b border-brand-border bg-brand-bg/40"><Acciones key={t.id} t={t} user={user} equipo={equipo} sinPuesto={sinPuesto} admins={admins} acciones={acciones} onAviso={onAviso} /></div>}
    <div className="px-5 py-4 space-y-4">
      <Conversacion ticket={t} yo="ti" cargarAdjunto={cargarAdjunto} />
      {isAdmin && t.estado === 'recibido' && <p className="text-xs text-brand-slate">Al responder, el ticket queda en proceso a tu nombre.</p>}
      {isAdmin && estaAbierto(t) && <CampoMensaje key={t.id} borrador={`respuesta:${t.id}`} onEnviar={async (texto, archivos) => { await acciones.responder(t, texto, archivos); if (t.estado === 'recibido') onAviso('Respuesta enviada. El ticket quedó a tu nombre'); }} placeholder={`Responder a ${t.creadoPor?.nombre?.split(' ')[0] || 'la persona'}…`} />}
    </div>
  </article>
);

const enGrande = () => window.matchMedia('(min-width: 1024px)').matches;

// Sin filtro en la dirección ('' o ausente) o con uno que no existe: los abiertos
const filtroDe = (ver) => (['mios', 'resueltos', 'todos'].includes(ver) ? ver : 'abiertos');

// El ticket abierto y los filtros están en la dirección (ver hooks/useNavegacion).
const SolicitudesScreen = ({ db, user, onBack, nav, onNavigate, onReflejar, onAtras }) => {
  const isAdmin = user.role === 'Administrador';
  const { tickets, loading, ...acciones } = useTicketsTI(db, user);
  const [filtro, setFiltro] = useState(filtroDe(nav.params.ver));
  const [term, setTerm] = useState(nav.params.q ?? '');
  const deRuta = nav.params.ticketId ?? null;
  const [selId, setSelId] = useState(deRuta);
  const [nuevo, setNuevo] = useState({ montado: false, abierto: false });
  const { show: showToast } = useToast();
  useEffect(() => { setSelId(deRuta); }, [deRuta, nav.n]);
  // Llegar desde otro lado (buscador, aviso, Atrás) trae sus propios filtros: los de antes no quedan puestos
  useEffect(() => { setTerm(nav.params.q ?? ''); setFiltro(filtroDe(nav.params.ver)); // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por navegación
  }, [nav.n]);
  useEffect(() => { onReflejar({ ticketId: deRuta, ver: filtro === 'abiertos' ? '' : filtro, q: term.trim() }); }, [deRuta, filtro, term, onReflejar]);
  // En pantalla grande la lista sigue a la vista: cambiar de ticket no llena el historial. En celular, Atrás vuelve a la lista.
  const abrirTicket = (id) => onNavigate('solicitudes', { ticketId: id, ver: filtro === 'abiertos' ? '' : filtro, q: term.trim() }, enGrande() ? { quieto: true, reemplazar: true } : {});

  const handleCrear = async (datos, { persona, tomar }) => {
    const { id, codigo } = await acciones.crearPor(persona, datos, tomar);
    setNuevo(p => ({ ...p, abierto: false }));
    showToast(`Ticket ${codigo} creado a nombre de ${persona.nombre || persona.email}`, { action: { label: 'Ver', onClick: () => onNavigate('solicitudes', { ticketId: id }) } });
  };

  // Las cuentas, para saber a quién se le puede pasar un ticket
  const usuarios = useUsuarios(db, isAdmin);
  const { puestos, archivados, loading: cargandoPuestos } = usePuestos(db, user);

  const abiertos = tickets.filter(estaAbierto).length;
  const nuevas = pendientesTI(tickets, user.uid, usuarios).length;
  const mios = tickets.filter(t => estaAbierto(t) && esMio(t, user)).length;
  const lista = useMemo(() => {
    return ordenarTickets(tickets.filter(t =>
      (filtro === 'todos' || (filtro === 'abiertos' ? estaAbierto(t) : filtro === 'mios' ? estaAbierto(t) && esMio(t, user) : !estaAbierto(t)))
      && coincide(term, camposTicket(t))));
  }, [tickets, filtro, term, user]);

  const sel = tickets.find(t => t.id === selId);
  const equipo = useEquipoDelTicket(db, sel?.equipoId);
  const sinPuesto = !!sel?.puestoId && !cargandoPuestos && ![...puestos, ...archivados].some(p => p.id === sel.puestoId);
  const noExiste = !!deRuta && !loading && !tickets.some(t => t.id === deRuta);
  useEffect(() => {
    if (!noExiste) return;
    showToast('Ese ticket no existe. Revisa el enlace');
    onNavigate('solicitudes', {}, { reemplazar: true, quieto: true });
  }, [noExiste, showToast, onNavigate]);
  // Los archivos de la conversación abierta se leen de su ticket
  const cargarAdjunto = useCallback((adj) => leerAdjunto(db, selId, adj), [db, selId]);
  // En pantalla grande se muestra la primera, pero solo se marca como vista la que la persona abre
  useEffect(() => { if (!selId && !deRuta && lista.length && enGrande()) setSelId(lista[0].id); }, [lista, selId, deRuta]);
  const marcar = useRef(acciones.marcarVisto);
  marcar.current = acciones.marcarVisto;
  const porMarcar = sel && deRuta === sel.id && isAdmin && (sel.vistoPorTI === false || meLoAsignaron(sel, user.uid)) ? sel : null;
  const ultimoSel = useRef(null);
  ultimoSel.current = porMarcar;
  useEffect(() => { if (ultimoSel.current) marcar.current(ultimoSel.current).catch(e => console.error('No se marcó como visto:', e)); }, [porMarcar?.id, porMarcar?.vistoPorTI, porMarcar?.asignadoSinVer]);

  return (
    <div className="min-h-screen bg-brand-bg font-sans">
      <div className="fixed inset-0 bg-glow pointer-events-none" />
      <main className="relative z-10 max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <header className="flex items-center gap-3 sm:gap-4 mb-5">
          {onBack && <button onClick={onBack} aria-label="Volver al inventario" title="Volver al inventario"
            className="w-11 h-11 raton:w-10 raton:h-10 flex items-center justify-center vidrio rounded-xl transition text-brand-slate hover:text-brand-ink flex-shrink-0">
            <ArrowLeft size={18} />
          </button>}
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-brand-ink">Tickets</h1>
            <p className="text-xs text-brand-gray mt-0.5">
              {loading ? 'Cargando…' : `${abiertos} abierto${abiertos === 1 ? '' : 's'}${nuevas ? ` · ${nuevas} ${nuevas === 1 ? 'pide' : 'piden'} atención` : ''} · lo que reportan los colaboradores`}
            </p>
          </div>
          {isAdmin && (
            <button type="button" onClick={() => setNuevo({ montado: true, abierto: true })} aria-label="Nuevo ticket" title="Registrar un ticket a nombre de otra persona"
              className="ml-auto flex items-center justify-center gap-2 min-w-11 vidrio-naranja text-sm font-semibold px-3 sm:px-4 h-11 raton:h-10 rounded-xl transition flex-shrink-0">
              <Plus size={15} aria-hidden="true" /> <span className="hidden sm:inline">Nuevo ticket</span>
            </button>
          )}
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)] gap-4 items-start">
          <section className={`bg-white border border-brand-border rounded-2xl shadow-card overflow-clip ${sel ? 'hidden lg:block' : ''}`}>
            <div className="p-3 border-b border-brand-border space-y-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
                <input value={term} onChange={e => setTerm(e.target.value)} placeholder="Persona, equipo o código"
                  aria-label="Buscar tickets por persona, puesto, equipo o código" className={`${fieldClass} pl-9`} />
              </div>
              <div role="radiogroup" aria-label="Mostrar" onKeyDown={teclasRadio} className="grid grid-cols-2 min-[360px]:flex min-[360px]:flex-wrap gap-1 p-1 vidrio rounded-xl">
                {FILTROS.filter(([k]) => isAdmin || k !== 'mios').map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={filtro === k} tabIndex={tabRadio(filtro === k)} onClick={() => setFiltro(k)}
                    className={`flex-auto px-2 h-11 raton:h-8 rounded-lg text-[13px] whitespace-nowrap font-medium transition ${filtro === k ? 'bg-brand-ink text-white' : 'text-brand-slate hover:text-brand-ink'}`}>
                    {label}{k === 'abiertos' && abiertos ? ` · ${abiertos}` : k === 'mios' && mios ? ` · ${mios}` : ''}
                  </button>
                ))}
              </div>
            </div>
            {loading ? (
              <div className="flex justify-center py-10"><Loader2 size={20} className="animate-spin text-brand-ember" /></div>
            ) : lista.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 px-4 text-center">
                <Inbox size={26} className="text-brand-gray/50" aria-hidden="true" />
                <p className="text-sm text-brand-gray">{filtro === 'abiertos' && !term ? 'No hay tickets abiertos.' : filtro === 'mios' && !term ? 'No tienes tickets a tu nombre.' : 'Ningún ticket coincide.'}</p>
                {(term || filtro !== 'abiertos') && (
                  <Button variant="secondary" size="sm" onClick={() => { if (term && filtro !== 'todos') setFiltro('todos'); else { setTerm(''); setFiltro('abiertos'); } }}>
                    {term && filtro !== 'todos' ? 'Buscar en todos los tickets' : 'Ver los abiertos'}
                  </Button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-brand-border max-h-[calc(100vh-220px)] overflow-y-auto">
                {lista.map(t => <Fila key={t.id} t={t} uid={user.uid} usuarios={usuarios} activa={t.id === selId} onClick={() => abrirTicket(t.id)} />)}
              </ul>
            )}
          </section>

          <div className={sel ? '' : 'hidden lg:block'}>
            {sel ? (
              <Detalle t={sel} user={user} equipo={equipo} sinPuesto={sinPuesto} admins={usuarios} isAdmin={isAdmin} acciones={acciones} cargarAdjunto={cargarAdjunto} onCerrar={() => onAtras({ ver: filtro === 'abiertos' ? '' : filtro, q: term.trim() })} onAviso={(m) => showToast(m)}
                onVerPuesto={onNavigate ? (puestoId) => onNavigate('puestos', { puestoId }) : undefined} />
            ) : (
              <div className="bg-white/60 border border-dashed border-brand-border rounded-2xl py-16 text-center text-sm text-brand-gray">Elige un ticket para verlo.</div>
            )}
          </div>
        </div>
      </main>
      {nuevo.montado && <NuevoTicketModal db={db} user={user} isOpen={nuevo.abierto} onClose={() => setNuevo(p => ({ ...p, abierto: false }))} onCrear={handleCrear}
        tickets={tickets} onVerTicket={(id) => { setNuevo(p => ({ ...p, abierto: false })); onNavigate('solicitudes', { ticketId: id }); }} />}
    </div>
  );
};

export default SolicitudesScreen;
