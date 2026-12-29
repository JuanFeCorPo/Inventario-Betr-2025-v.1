// ─────────────────────────────────────────────
//  Mantenimientos preventivos (CPU y portátiles), con dos vistas: el cronograma
//  del año (formato F-MAN-01, ver CronogramaView) y 4 columnas por urgencia.
//  Cada equipo se nombra por su puesto ("Optimización #1") con su Nº debajo,
//  agrupado por equipo de trabajo: "CPU" a secas no dice cuál es.
//  Registrar usa lo mismo que la hoja de vida: si el equipo está en un puesto,
//  queda también en el historial del puesto (F-MAN-02).
// ─────────────────────────────────────────────

import { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, AlertTriangle, CheckCircle2, Loader2, Laptop, Cpu, ListChecks, X } from 'lucide-react';
import { Button, EmptyState, Spinner } from '../components/ui';
import { formatFecha } from '../utils/format';
import useInventory from '../hooks/useInventory';
import usePuestos from '../hooks/usePuestos';
import useToast from '../hooks/useToast';
import { groupMaintenanceByUrgency, GRUPOS_URGENCIA, proximoTrasRegistrar, olvidadosPorArchivo } from '../utils/maintenance';
import { ubicacionEquipo } from '../utils/puestos';
import { teclasRadio, tabRadio } from '../hooks/usePopover';
import { MantenimientoModal } from '../components/puestos/PuestoModals';
import CronogramaView from '../components/mantenimiento/CronogramaView';

const VISTAS = [['cronograma', 'Cronograma'], ['urgencia', 'Por urgencia']];

const URGENCIA_STYLES = {
  'vencido':     { dot: 'bg-rose-500',    text: 'text-rose-700' },
  'esta-semana': { dot: 'bg-amber-500',   text: 'text-amber-800' },
  'este-mes':    { dot: 'bg-violet-500',  text: 'text-violet-700' },
  'proximo':     { dot: 'bg-emerald-500', text: 'text-emerald-700' },
};

// Texto corto para la línea: "Hace 4 d", "Hoy", "12 d" (el lector de pantalla oye el largo)
const diasCorto = (dias) => {
  if (dias < 0) return `Hace ${Math.abs(dias)} d`;
  if (dias === 0) return 'Hoy';
  return `${dias} d`;
};

const diasLargo = (dias) => {
  if (dias < 0) return `vencido hace ${Math.abs(dias)} día${Math.abs(dias) !== 1 ? 's' : ''}`;
  if (dias === 0) return 'vence hoy';
  return `vence en ${dias} día${dias !== 1 ? 's' : ''}`;
};

// En el grupo "En stock" todas dirían "En stock (Betrmedia)": ahí se nombra el equipo.
const conTituloDeFila = (item, ubic) => (ubic.puesto || ubic.grupo !== 'En stock' ? ubic : { ...ubic, titulo: item.nombre || ubic.titulo });

// Agrupa las filas de una columna por equipo de trabajo, en el orden de urgencia
// (el grupo con el equipo más urgente va primero).
const porGrupo = (rows) => {
  const m = new Map();
  for (const r of rows) (m.get(r.ubic.grupo) ?? m.set(r.ubic.grupo, []).get(r.ubic.grupo)).push(r);
  return [...m];
};

// `elegidos` (Set de ids) = se están eligiendo varios; null = tocar una fila la registra.
const UrgencyColumn = ({ group, isAdmin, onRegister, elegidos, onElegir }) => {
  const style = URGENCIA_STYLES[group.key];
  const { rows } = group;
  const todos = !!elegidos && rows.length > 0 && rows.every(r => elegidos.has(r.item.id));
  const resumen = !rows[0] ? null
    : group.key === 'vencido' ? `el más antiguo, ${diasLargo(rows[0].info.diasRestantes).replace('vencido ', '')}`
      : `próximo ${formatFecha(rows[0].info.proximaFecha)}`;
  return (
    <section aria-label={`${group.label}: ${rows.length}`} className="bg-white border border-brand-border rounded-2xl shadow-card overflow-hidden">
      <header className="px-4 pt-3 pb-2.5 border-b border-brand-border">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${style.dot}`} aria-hidden="true" />
          <h2 className="text-xs font-semibold text-brand-slate uppercase tracking-wider flex-1">{group.label}</h2>
          {elegidos && rows.length > 0 && (
            <button type="button" onClick={() => onElegir(rows, !todos)} aria-label={`${todos ? 'Quitar' : 'Elegir'} todos: ${group.label}`}
              className="px-2 py-2 -my-3.5 raton:-my-2 -mr-2 min-h-11 raton:min-h-0 text-xs font-semibold text-brand-ember hover:underline underline-offset-2">
              {todos ? 'Quitar todos' : 'Elegir todos'}
            </button>
          )}
        </div>
        <div className="flex items-baseline justify-between gap-2 mt-1">
          <p className={`text-3xl font-bold tabular-nums leading-none ${rows.length ? style.text : 'text-brand-gray'}`}>{rows.length}</p>
          {resumen && <p className="text-xs text-brand-gray text-right">{resumen}</p>}
        </div>
      </header>
      {rows.length === 0 ? <p className="text-xs text-brand-gray text-center py-4">Nada aquí.</p> : porGrupo(rows).map(([grupo, filas]) => (
        <div key={grupo}>
          <h3 className="px-4 pt-2.5 pb-1 text-[11px] font-semibold text-brand-gray uppercase tracking-wider truncate">
            {grupo} <span className="font-normal tabular-nums">· {filas.length}</span>
          </h3>
          <ul className="pb-1">
            {filas.map(({ item, info, ubic }) => {
              const Icon = item.categoria === 'CPU' ? Cpu : Laptop;
              const content = (
                <>
                  {elegidos && <input type="checkbox" tabIndex={-1} aria-hidden="true" readOnly checked={elegidos.has(item.id)} className="w-4 h-4 pointer-events-none flex-shrink-0 accent-[#1C2B35]" />}
                  <Icon size={14} className="text-brand-gray flex-shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-brand-ink leading-snug line-clamp-2 break-words">{ubic.titulo}</span>
                    <span className="block text-xs text-brand-gray truncate">
                      {item.categoria === 'Laptops' ? 'Portátil' : item.categoria} · <span className="font-mono">{item.numeroInventario || item.nombre}</span>
                    </span>
                  </span>
                  <span className={`text-xs font-semibold tabular-nums whitespace-nowrap ${style.text}`} aria-hidden="true">{diasCorto(info.diasRestantes)}</span>
                  <span className="sr-only">, {diasLargo(info.diasRestantes)}</span>
                </>
              );
              return (
                <li key={item.id}>
                  {isAdmin ? (
                    <button type="button" title={`${formatFecha(info.proximaFecha)}${elegidos ? '' : ' · Toca para registrar el mantenimiento'}`}
                      {...(elegidos ? { role: 'checkbox', 'aria-checked': elegidos.has(item.id) } : {})}
                      onClick={() => (elegidos ? onElegir([{ item }], !elegidos.has(item.id)) : onRegister({ item, info, ubic }))}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-4 py-1.5 text-left hover:bg-brand-bg/70 transition-colors">
                      {content}
                    </button>
                  ) : (
                    <div className="min-h-[44px] flex items-center gap-2.5 px-4 py-1.5">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
};

const datosModal = (r) => ({ equipo: r?.item, ubicacion: r?.ubic.titulo, proximaFecha: r?.info?.proximaFecha, conPuesto: !!r?.ubic.puesto, fechaInicial: r?.fechaInicial ?? null });

// En celular (también acostado) el cronograma de doce meses no cabe: se entra por lo urgente
const esCelular = () => window.matchMedia('(max-width: 639px), (max-height: 500px)').matches;

const vistaDe = (ver) => (VISTAS.some(([k]) => k === ver) ? ver : esCelular() ? 'urgencia' : 'cronograma');

const MaintenanceScreen = ({ db, user, onBack, nav, onReflejar }) => {
  const isAdmin = user.role === 'Administrador';
  const { items, loading, registrarEvento: registrarEnEquipo } = useInventory(db, user);
  const { puestos, archivados, loading: cargandoPuestos, registrarEvento: registrarEnPuesto, registrarPreventivos, incluirEnMantenimiento } = usePuestos(db, user);
  const [vista, setVista] = useState(() => vistaDe(nav.params.ver));
  // Atrás, o llegar desde otro lado, trae su propia vista
  useEffect(() => { setVista(vistaDe(nav.params.ver)); setElegidos(null); // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por navegación
  }, [nav.n]);
  useEffect(() => { onReflejar({ ver: vista === (esCelular() ? 'urgencia' : 'cronograma') ? '' : vista }); }, [vista, onReflejar]);
  const [target, setTarget] = useState(null); // { item, info?, ubic, fechaInicial? }
  const [elegidos, setElegidos] = useState(null); // Set de ids mientras se eligen varios
  const [registrarVarios, setRegistrarVarios] = useState(false);
  const { show: showToast } = useToast();

  const groups = useMemo(() => {
    const porId = new Map(puestos.map(p => [p.id, p]));
    const found = groupMaintenanceByUrgency(items).map(g => ({
      ...g, rows: g.rows.map(r => ({ ...r, ubic: conTituloDeFila(r.item, ubicacionEquipo(r.item, porId)) })),
    }));
    return GRUPOS_URGENCIA.map(g => found.find(f => f.key === g.key) ?? { ...g, rows: [] });
  }, [items, puestos]);
  const totalRelevantes = useMemo(() => groups.reduce((n, g) => n + g.rows.length, 0), [groups]);

  // Solo cuentan los que siguen en la lista (otra persona pudo registrarlos o darlos de baja mientras tanto)
  const filasElegidas = useMemo(() => (elegidos ? groups.flatMap(g => g.rows).filter(r => elegidos.has(r.item.id)) : []), [groups, elegidos]);
  const elegir = (rows, si) => setElegidos(prev => {
    const s = new Set(prev);
    rows.forEach(({ item }) => (si ? s.add(item.id) : s.delete(item.id)));
    return s;
  });
  // Salieron de un puesto archivado sin volver a pedir mantenimiento (pasaba hasta diciembre de 2026)
  const olvidados = useMemo(() => (loading || cargandoPuestos ? [] : olvidadosPorArchivo(items, archivados)), [items, archivados, loading, cargandoPuestos]);
  const [incluyendo, setIncluyendo] = useState(false);
  const incluir = async () => {
    const n = olvidados.length;
    setIncluyendo(true);
    try {
      const deshacer = await incluirEnMantenimiento(olvidados);
      showToast(n === 1 ? 'El equipo vuelve a pedir mantenimiento' : `${n} equipos vuelven a pedir mantenimiento`, { action: { label: 'Deshacer', onClick: async () => {
        try { await deshacer(); showToast('Siguen sin pedir mantenimiento'); }
        catch { showToast('No se pudo deshacer. Revisa tu conexión e inténtalo de nuevo.'); }
      } } });
    } catch (e) { console.error(e); showToast('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'); }
    finally { setIncluyendo(false); }
  };
  const cerrarModal = () => { setTarget(null); setRegistrarVarios(false); };

  // Si falla, el error se propaga al modal (que lo muestra y deja reintentar).
  const conDeshacer = (mensaje, deshacer) => showToast(mensaje, { action: { label: 'Deshacer', onClick: async () => {
    try { await deshacer(); showToast('Se quitó del cronograma y de la hoja de vida'); }
    catch { showToast('No se pudo deshacer. Revisa tu conexión e inténtalo de nuevo.'); }
  } } });
  const handleConfirm = async (ev) => {
    if (registrarVarios) {
      const n = filasElegidas.length;
      const deshacer = await registrarPreventivos(filasElegidas.map(({ item, ubic }) => ({ item, puesto: ubic.puesto })), ev);
      setRegistrarVarios(false);
      setElegidos(null);
      conDeshacer(n === 1 ? 'Mantenimiento registrado' : `${n} mantenimientos registrados`, deshacer);
      return;
    }
    const { item, ubic } = target;
    const deshacer = ubic.puesto ? await registrarEnPuesto(ubic.puesto, ev, item) : await registrarEnEquipo(item, ev);
    setTarget(null);
    conDeshacer(target.info ? `Mantenimiento de ${ubic.titulo} registrado · próximo ${formatFecha(proximoTrasRegistrar(item, ev.fecha))}` : `Mantenimiento de ${ubic.titulo} registrado`, deshacer);
  };

  return (
    <main className="min-h-screen bg-brand-bg font-sans">
      <div className="fixed inset-0 bg-glow pointer-events-none" />

      <div className="relative z-10 max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-6">

        <header className="flex items-center gap-4 mb-5 flex-wrap">
          {onBack && <button onClick={onBack} aria-label="Volver al inventario" title="Volver al inventario"
            className="w-11 h-11 raton:w-10 raton:h-10 flex items-center justify-center vidrio rounded-xl transition text-brand-slate hover:text-brand-ink">
            <ArrowLeft size={18} />
          </button>}
          <div className="min-w-0 flex-1 basis-64">
            <h1 className="text-xl font-bold text-brand-ink">Mantenimientos preventivos</h1>
            <p className="text-xs text-brand-gray mt-0.5">
              {vista === 'cronograma' ? 'Cronograma del año. Lo que registras en un puesto aparece aquí solo' : 'Cada uno vence al terminar su mes programado en el cronograma'}{!isAdmin || vista === 'cronograma' ? '.' : elegidos ? '. Elige los que hiciste el mismo día.' : '. Toca uno para registrarlo.'}
            </p>
          </div>
          <div role="radiogroup" aria-label="Vista" onKeyDown={teclasRadio} className="flex gap-1 p-1 vidrio rounded-xl w-full sm:w-fit">
            {VISTAS.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={vista === k} tabIndex={tabRadio(vista === k)} onClick={() => { setVista(k); setElegidos(null); }}
                className={`h-11 raton:h-8 px-3 flex-1 sm:flex-none rounded-lg text-sm font-medium transition whitespace-nowrap ${vista === k ? 'bg-brand-ink text-white' : 'text-brand-slate hover:text-brand-ink'}`}>
                {label}
              </button>
            ))}
          </div>
          {vista === 'urgencia' && isAdmin && !loading && totalRelevantes > 1 && (
            <Button variant="secondary" size="sm" onClick={() => setElegidos(elegidos ? null : new Set())} className="flex items-center gap-1.5">
              {elegidos ? <X size={14} aria-hidden="true" /> : <ListChecks size={14} aria-hidden="true" />} {elegidos ? 'Cancelar selección' : 'Elegir varios'}
            </Button>
          )}
        </header>

        {isAdmin && olvidados.length > 0 && (
          <section aria-label="Equipos sin mantenimiento" className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-4 px-4 py-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-amber-900">
            <AlertTriangle size={18} className="flex-shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-60 text-sm">
              <p className="font-semibold">{olvidados.length === 1 ? 'Un equipo salió' : `${olvidados.length} equipos salieron`} de un puesto archivado y no {olvidados.length === 1 ? 'está' : 'están'} pidiendo mantenimiento</p>
              <p className="text-xs mt-0.5 break-words">{olvidados.slice(0, 6).map(i => i.numeroInventario || i.nombre).join(', ')}{olvidados.length > 6 ? ` y ${olvidados.length - 6} más` : ''}</p>
            </div>
            <Button variant="secondary" size="sm" disabled={incluyendo} onClick={incluir} className="flex items-center gap-1.5">{incluyendo && <Spinner size="sm" tone="dark" />} Volver a pedirlo</Button>
          </section>
        )}

        {loading || cargandoPuestos ? (
          <div className="flex flex-col items-center gap-3 py-16 text-brand-gray">
            <Loader2 size={24} className="animate-spin text-brand-ember" />
            <span className="text-sm">Cargando equipos…</span>
          </div>
        ) : vista === 'cronograma' ? (
          <CronogramaView db={db} isAdmin={isAdmin} items={items} puestos={puestos} archivados={archivados} onRegister={setTarget} showToast={showToast} />
        ) : totalRelevantes === 0 ? (
          <div className="bg-white border border-brand-border rounded-2xl">
            <EmptyState icon={<CheckCircle2 size={32} className="text-emerald-400" />} title="No hay mantenimientos pendientes por ahora." />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
            {groups.map(group => (
              <UrgencyColumn key={group.key} group={group} isAdmin={isAdmin} onRegister={setTarget} elegidos={elegidos} onElegir={elegir} />
            ))}
          </div>
        )}
      </div>

      {/* Barra de la selección: siempre a la vista (en celular, sobre las pestañas) */}
      {elegidos && (
        <div data-barra-seleccion className="print:hidden sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] bajo:bottom-14 lg:bottom-4 z-20 flex justify-center px-4 pb-2 animate-reveal">
          <div className="flex items-center gap-4 bg-brand-ink text-white rounded-2xl shadow-xl pl-5 pr-2 py-2">
            <p role="status" className="text-sm tabular-nums whitespace-nowrap">{filasElegidas.length} elegido{filasElegidas.length === 1 ? '' : 's'}</p>
            <Button size="sm" disabled={filasElegidas.length === 0} onClick={() => setRegistrarVarios(true)}>Registrar mantenimiento</Button>
          </div>
        </div>
      )}

      <MantenimientoModal isOpen={!!target || registrarVarios} onClose={cerrarModal} onConfirm={handleConfirm} varios={registrarVarios ? filasElegidas : null}
        {...datosModal(target ?? (registrarVarios ? filasElegidas[0] : null))} />
    </main>
  );
};

export default MaintenanceScreen;
