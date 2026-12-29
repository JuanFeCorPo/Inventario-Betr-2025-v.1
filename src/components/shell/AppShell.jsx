// ─────────────────────────────────────────────
//  Marco común del personal de T.I.: encabezado con pestañas (Inicio,
//  Solicitudes, Puestos, Mantenimientos), avisos y menú de usuario; en
//  celular y tableta (hasta lg), barra de pestañas abajo. Cada pestaña lleva cuántas cosas piden
//  atención. La barra es oscura (tinta de marca) con botones translúcidos.
// ─────────────────────────────────────────────

import { useCallback, useEffect, useState } from 'react';
import { Home, MessageSquareWarning, Monitor, Wrench, LogOut, Users, ChevronDown, ShieldCheck, Eye, PencilLine, BellRing, Search , PackagePlus } from 'lucide-react';
import { LOGO_URL } from '../../config/constants';
import { usePopover } from '../../hooks/usePopover';
import useToast from '../../hooks/useToast';
import AlertsBell from '../AlertsBell';
import AvisoConexion from './AvisoConexion';
import Avatar from './Avatar';
import BuscadorGlobal from './BuscadorGlobal';

const PESTANAS = [
  { key: 'dashboard',   label: 'Inicio',         icon: Home,                 conteo: null,             aviso: '' },
  { key: 'solicitudes', label: 'Tickets',        icon: MessageSquareWarning, conteo: 'solicitudes',    aviso: 'sin atender', accion: true },
  { key: 'puestos',     label: 'Puestos',        icon: Monitor,              conteo: 'puestos',        aviso: 'con pendientes' },
  { key: 'maintenance', label: 'Mantenimientos', corto: 'Mantenim.', icon: Wrench,               conteo: 'mantenimientos', aviso: 'vencidos' },
];

// Botón translúcido de la barra oscura (vidrio sobre la tinta de marca)
export const VIDRIO = 'vidrio-oscuro';

// Naranja = pide acción (solicitudes); translúcida = para tener presente (puestos, mantenimientos)
const Insignia = ({ n, accion = false, className = '' }) => (n > 0 ? (
  <span aria-hidden="true" className={`min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-[11px] font-bold rounded-full tabular-nums ${accion ? 'bg-brand-orange text-brand-cocoa' : 'bg-white/15 text-white ring-1 ring-white/20'} ${className}`}>
    {n > 99 ? '99+' : n}
  </span>
) : null);

const etiquetaPestana = (p, n) => (n > 0 ? `${p.label}: ${n} ${p.aviso}` : p.label);
// Nombre visible: el del perfil; si no hay, la parte del correo antes de la @.
const nombreVisible = (user) => (user.nombre || '').trim() || (user.email || '').split('@')[0];
const ROL = {
  Administrador: { icon: ShieldCheck, cls: 'bg-brand-orange/15 text-brand-ember' },
  Auxiliar:      { icon: PackagePlus, cls: 'bg-emerald-50 text-emerald-800' },
  Lector:        { icon: Eye,         cls: 'bg-blue-50 text-blue-700' },
};

const RolBadge = ({ role }) => {
  const r = ROL[role] ?? ROL.Lector;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${r.cls}`}>
      <r.icon size={12} aria-hidden="true" /> {role}
    </span>
  );
};

const MenuUsuario = ({ user, onUsers, enUsuarios, onLogout, onGuardarNombre, avisos }) => {
  const { open, setOpen, ref, shown } = usePopover();
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const item = 'w-full flex items-center gap-2.5 px-3 py-2.5 min-h-11 raton:min-h-0 text-sm text-left text-brand-ink hover:bg-brand-bg rounded-lg transition-colors';
  const esAdmin = user.role === 'Administrador';
  const sinNombre = !(user.nombre || '').trim();

  const cerrarNombre = () => { setEditando(false); requestAnimationFrame(() => ref.current?.querySelector('[role="menuitem"]')?.focus()); };
  const guardar = async (e) => {
    e.preventDefault();
    if (nombre.trim().length < 3) { setError('Escribe tu nombre y apellido.'); return; }
    setGuardando(true); setError('');
    try { await onGuardarNombre(nombre.trim()); cerrarNombre(); }
    catch { setError('No se pudo guardar. Revisa tu conexión.'); }
    finally { setGuardando(false); }
  };

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Cuenta de ${nombreVisible(user)} (${user.role})`}
        className={`flex items-center gap-2.5 h-11 pl-1.5 pr-2.5 rounded-xl transition ${VIDRIO} ${enUsuarios ? 'ring-2 ring-brand-orange' : ''}`}>
        <Avatar user={user} />
        <span className="hidden xl:block text-left min-w-0 max-w-[140px] 2xl:max-w-[180px]">
          <span className="block text-sm font-semibold text-white leading-tight truncate">{nombreVisible(user)}</span>
          <span className="block text-[11px] text-brand-amber font-medium leading-tight">{user.role}</span>
        </span>
        <ChevronDown size={14} className={`text-white/60 hidden sm:block transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {shown && (
        <div className={`absolute right-0 top-12 z-50 w-72 bg-white border border-brand-border rounded-2xl shadow-xl shadow-brand-ink/10 overflow-hidden ${open ? 'animate-pop-in' : 'animate-pop-out'}`}>
          <div className="flex items-center gap-3 px-4 py-4 border-b border-brand-border bg-brand-bg/50">
            <Avatar user={user} size="lg" />
            <div className="min-w-0">
              <p className="text-base font-semibold text-brand-ink leading-tight truncate">{nombreVisible(user)}</p>
              <p className="text-xs text-brand-gray truncate mb-1">{user.email}</p>
              <RolBadge role={user.role} />
            </div>
          </div>
          {editando ? (
            <form onSubmit={guardar} className="p-3 space-y-2 border-b border-brand-border">
              <label className="block text-xs font-semibold text-brand-slate" htmlFor="mi-nombre">Tu nombre</label>
              <input id="mi-nombre" value={nombre} onChange={e => { setNombre(e.target.value); setError(''); }} autoFocus
                placeholder="Ej: Juan Felipe Cortés" maxLength={120}
                className="w-full bg-brand-bg border border-brand-border text-brand-ink text-base raton:text-sm px-3 h-11 raton:h-9 rounded-lg focus:outline-none focus:bg-white focus:border-transparent focus:ring-2 focus:ring-[#B86E00]" />
              {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={cerrarNombre} className="text-sm text-brand-slate hover:text-brand-ink px-3 h-11 raton:h-8 rounded-lg vidrio">Cancelar</button>
                <button type="submit" disabled={guardando} className="text-sm font-semibold vidrio-naranja px-3 h-11 raton:h-8 rounded-lg disabled:opacity-60">
                  {guardando ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </form>
          ) : null}
          <div role="menu" aria-label="Cuenta" className="p-1.5">
            {esAdmin && onGuardarNombre && !editando && (
              <button role="menuitem" type="button" className={item} onClick={() => { setNombre(user.nombre || ''); setEditando(true); }}>
                <PencilLine size={15} className="text-brand-slate" aria-hidden="true" /> {sinNombre ? 'Agregar mi nombre' : 'Cambiar mi nombre'}
              </button>
            )}
            {esAdmin && (
              <button role="menuitem" type="button" aria-current={enUsuarios ? 'page' : undefined} className={item} onClick={() => { setOpen(false); onUsers(); }}>
                <Users size={15} className="text-brand-slate" aria-hidden="true" /> Usuarios
              </button>
            )}
            {avisos?.permiso === 'default' && (
              <button role="menuitem" type="button" className={`${item} min-[1400px]:hidden`} onClick={() => { setOpen(false); avisos.pedirPermiso(); }}>
                <BellRing size={15} className="text-brand-slate" aria-hidden="true" /> Activar avisos de tickets
              </button>
            )}
            <button role="menuitem" type="button" className={`${item} text-rose-700`} onClick={() => { setOpen(false); onLogout(); }}>
              <LogOut size={15} aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
          <p className="hidden raton:block px-4 py-2.5 border-t border-brand-border text-xs text-brand-gray">
            Atajos: <kbd className="font-mono text-brand-slate">/</kbd> busca en todo{esAdmin && <> · <kbd className="font-mono text-brand-slate">N</kbd> añade un equipo en Inicio</>}
          </p>
        </div>
      )}
    </div>
  );
};

// `avisos`: { permiso, pedirPermiso } de useAvisosRespuesta; el botón sale mientras la persona no haya decidido.
const AppShell = ({ user, screen, onNavigate, onLogout, onGuardarNombre, resumen, avisos, datosBusqueda, onAbrirBuscador, children }) => {
  const [buscando, setBuscando] = useState(false);
  const { show: showToast } = useToast();
  const ocultarAviso = async (alerta) => {
    try {
      await resumen.dismissAlert(alerta);
      showToast('Aviso oculto 15 días para todo T.I.', { action: { label: 'Deshacer', onClick: async () => {
        try { await resumen.mostrarAlerta(alerta); showToast('El aviso vuelve a la campana'); }
        catch { showToast('No se pudo deshacer. Revisa tu conexión e inténtalo de nuevo.'); }
      } } });
    } catch (e) { console.error(e); showToast('No se pudo ocultar el aviso. Revisa tu conexión e inténtalo de nuevo.'); }
  };
  const abrirBuscador = useCallback(() => { onAbrirBuscador(); setBuscando(true); }, [onAbrirBuscador]);
  // "/" o Ctrl+K abren el buscador desde cualquier pantalla (no mientras se escribe ni sobre un modal)
  useEffect(() => {
    const onKey = (e) => {
      const ctrlK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
      const barra = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
        && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.isContentEditable;
      if ((!ctrlK && !barra) || document.querySelector('.modal-overlay[data-state="open"]')) return;
      e.preventDefault();
      abrirBuscador();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [abrirBuscador]);
  const elegir = (r) => {
    setBuscando(false);
    if (r.tipo === 'ticket') onNavigate('solicitudes', { ticketId: r.id });
    else if (r.tipo === 'puesto') onNavigate('puestos', { puestoId: r.id });
    else onNavigate('dashboard', { equipoId: r.id });
  };
  const verEquipos = (term) => { setBuscando(false); onNavigate('dashboard', { filtro: { estado: 'Todos', termino: term } }); };

  const actual = PESTANAS.some(p => p.key === screen) ? screen : null;
  const conteo = (p) => (p.conteo ? resumen.conteos[p.conteo] ?? 0 : 0);
  const irAlAviso = (alerta) => {
    if (alerta.navigateTo) onNavigate(alerta.navigateTo, alerta.navigateTo === 'maintenance' ? { ver: 'urgencia' } : alerta.params ?? {});
    else onNavigate('dashboard', { filtro: { categoria: alerta.filterCategory ?? 'Todos', estado: alerta.filterStatus ?? 'Todos' } });
  };

  return (
    <div className="min-h-screen bg-brand-bg pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <a href="#contenido" onClick={(e) => { e.preventDefault(); document.getElementById('contenido')?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:bg-white focus:px-3 focus:py-2 focus:rounded-lg focus:shadow-card">
        Saltar al contenido
      </a>
      <header className="print:hidden relative z-30 bg-nav-tech text-white shadow-[0_8px_24px_rgba(21,33,42,0.18)]">
        <div className="max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center gap-2 sm:gap-4 xl:gap-6">
          <button type="button" onClick={() => onNavigate('dashboard')} className="flex items-center gap-2 sm:gap-3 min-h-11 min-w-0 sm:flex-shrink-0 rounded-lg" aria-label="BETR MEDIA TECH, ir a Inicio">
            <span className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/[0.06] border border-white/[0.12] flex-shrink-0">
              <img src={LOGO_URL} alt="" className="h-6 w-auto object-contain" />
            </span>
            <span className="min-w-0 text-left">
              <span className="block text-xs min-[360px]:text-[13px] sm:text-[15px] lg:text-[13px] xl:text-[15px] font-bold tracking-[0.04em] sm:tracking-[0.08em] lg:tracking-[0.04em] xl:tracking-[0.08em] leading-tight sm:whitespace-nowrap">BETR MEDIA TECH</span>
              <span className="hidden sm:block text-[11px] text-white/60 leading-tight whitespace-nowrap">Activos y soporte de T.I.</span>
            </span>
          </button>

          <nav aria-label="Secciones" className="hidden lg:flex items-center gap-1 flex-1 min-w-0">
            {PESTANAS.map(p => {
              const activa = actual === p.key;
              const n = conteo(p);
              return (
                <button key={p.key} type="button" onClick={() => onNavigate(p.key)} aria-current={activa ? 'page' : undefined}
                  aria-label={etiquetaPestana(p, n)}
                  className={`relative flex items-center gap-1.5 xl:gap-2 h-11 px-2.5 xl:px-3.5 rounded-xl text-sm font-medium transition ${activa ? 'bg-white/[0.16] border border-white/30 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]' : VIDRIO}`}>
                  <p.icon size={16} aria-hidden="true" className={activa ? 'text-brand-amber' : ''} />
                  <span>{p.label}</span>
                  <Insignia n={n} accion={p.accion} />
                  {activa && <span aria-hidden="true" className="absolute left-3 right-3 -bottom-[14px] h-[3px] rounded-full bg-brand-orange" />}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2 flex-shrink-0">
            {actual !== 'dashboard' && (
              <button type="button" onClick={abrirBuscador} aria-label="Buscar en todo" title="Buscar en todo ( / o Ctrl+K )"
                className={`h-11 w-11 flex items-center justify-center rounded-xl transition ${VIDRIO}`}>
                <Search size={16} aria-hidden="true" />
              </button>
            )}
            {avisos?.permiso === 'default' && (
              <button type="button" onClick={avisos.pedirPermiso} title="Activar los avisos del navegador: te avisan al llegar un ticket nuevo o una respuesta, con la app abierta"
                aria-label="Activar avisos de tickets"
                className={`h-11 px-3 hidden min-[1400px]:flex items-center gap-2 rounded-xl text-sm font-medium transition ${VIDRIO}`}>
                <BellRing size={16} className="text-brand-amber" aria-hidden="true" /><span className="hidden 2xl:inline">Activar avisos</span>
              </button>
            )}
            <AlertsBell alerts={resumen.alerts} onGoTo={irAlAviso} onDismiss={user.role === 'Administrador' ? ocultarAviso : null} botonClassName={`h-11 w-11 ${VIDRIO}`} />
            <MenuUsuario user={user} onUsers={() => onNavigate('users')} enUsuarios={screen === 'users'} avisos={avisos} onLogout={onLogout} onGuardarNombre={onGuardarNombre} />
          </div>
        </div>

        {/* Inicio: la bienvenida en una línea y el buscador de toda la app */}
        {actual === 'dashboard' && (
          <div className="border-t border-white/[0.08]">
            <div className="max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-x-6 gap-y-2.5">
              <h1 className="text-base sm:text-lg font-semibold leading-tight">
                Bienvenido a <span className="tracking-wide whitespace-nowrap">BETR MEDIA TECH</span>
              </h1>
              <button type="button" onClick={abrirBuscador}
                className={`w-full md:w-[420px] h-11 px-3.5 flex items-center gap-2.5 rounded-xl text-sm text-left transition ${VIDRIO}`}>
                <Search size={16} className="text-brand-amber flex-shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">Buscar equipo, persona o ticket</span>
                <kbd className="hidden md:flex items-center justify-center w-6 h-6 text-xs font-mono rounded border border-white/20" aria-hidden="true">/</kbd>
              </button>
            </div>
          </div>
        )}
      </header>
      <AvisoConexion />

      <div id="contenido" tabIndex={-1} className="outline-none">{children}</div>
      <BuscadorGlobal isOpen={buscando} onClose={() => setBuscando(false)} datos={datosBusqueda} cargando={resumen.cargandoItems}
        onElegir={elegir} onVerEquipos={verEquipos} />

      {/* Celular y tableta: pestañas abajo, al alcance del pulgar */}
      <nav aria-label="Secciones" className="print:hidden lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#15212A]/90 backdrop-blur-md border-t border-white/10 shadow-[0_-8px_24px_rgba(21,33,42,0.18)] pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-4 max-w-3xl mx-auto">
          {PESTANAS.map(p => {
            const activa = actual === p.key;
            const n = conteo(p);
            return (
              <button key={p.key} type="button" onClick={() => onNavigate(p.key)} aria-current={activa ? 'page' : undefined}
                aria-label={etiquetaPestana(p, n)}
                className={`relative flex flex-col items-center justify-center gap-0.5 h-16 bajo:h-12 bajo:flex-row bajo:gap-1.5 text-[11px] sm:text-xs font-medium transition-colors ${activa ? 'text-white' : 'text-white/70'}`}>
                <span className={`relative flex items-center justify-center w-11 h-7 rounded-full ${activa ? 'bg-brand-orange/20 text-brand-amber ring-1 ring-brand-orange/30' : ''}`}>
                  <p.icon size={18} aria-hidden="true" />
                  <Insignia n={n} accion={p.accion} className="absolute -top-1 -right-1.5" />
                </span>
                {p.corto ? <><span className="min-[430px]:hidden">{p.corto}</span><span className="hidden min-[430px]:inline">{p.label}</span></> : p.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default AppShell;
