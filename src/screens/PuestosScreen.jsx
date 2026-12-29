// ─────────────────────────────────────────────
//  Puestos de trabajo: área → equipo de trabajo (como las carpetas de Drive)
//  → puesto, en filas compactas con la tira de casillas del F-MAN-02 para ver
//  de un vistazo qué tiene y qué le falta a cada uno. Abre la hoja de vida.
// ─────────────────────────────────────────────

import { useState, useMemo, useRef, useEffect } from 'react';
import { ArrowLeft, Plus, Search, Loader2, Monitor, AlertTriangle, FileUp, ChevronRight, X, Archive, Minus } from 'lucide-react';
import { EmptyState, Button } from '../components/ui';
import { formatFecha } from '../utils/format';
import {
  CASILLAS, agruparPuestos, componentesSinCodigo, equiposDelPuesto, equiposPorCasilla, grupoDe, incluidoEn, noAplicaCasilla, resumenPuesto, textoFalla, textoFaltan,
} from '../utils/puestos';
import useInventory from '../hooks/useInventory';
import usePuestos from '../hooks/usePuestos';
import useToast from '../hooks/useToast';
import { teclasRadio, tabRadio } from '../hooks/usePopover';
import { coincide, camposPuesto } from '../utils/buscar';
import HojaDeVida from '../components/puestos/HojaDeVida';
import { PuestoFormModal } from '../components/puestos/PuestoModals';
import ImportarHojasModal from '../components/puestos/ImportarHojasModal';
import { iconoCasilla } from '../components/puestos/casillaIcons';
import { yaImportado } from '../utils/importarHojas';
import { TITULOS } from '../utils/rutas';


// Tira de casillas: un ícono por casilla, lleno si tiene equipo, punteado si está vacía, solo una raya si no aplica.
const TiraCasillas = ({ puesto, equipos }) => {
  const por = equiposPorCasilla(equipos);
  const { porCasilla: sinCodigo } = componentesSinCodigo(puesto.observaciones);
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {CASILLAS.map(c => {
        const Icon = iconoCasilla(c.key, por[c.key]);
        const combo = incluidoEn(c.key, equipos);
        const tiene = por[c.key].length ? por[c.key].map(e => e.numeroInventario || e.nombre) : sinCodigo[c.key].length ? sinCodigo[c.key] : combo ? [`incluido en ${combo.numeroInventario || combo.nombre}`] : [];
        const lleno = tiene.length > 0;
        if (!lleno && noAplicaCasilla(c.key, equipos, puesto)) {
          return <span key={c.key} title={`${c.label}: no aplica`} className="w-6 h-6 flex items-center justify-center text-brand-gray"><Minus size={12} /></span>;
        }
        return (
          <span key={c.key} title={lleno ? `${c.label}: ${tiene.join(', ')}` : `Sin ${c.label.toLowerCase()}`}
            className={`w-6 h-6 flex items-center justify-center rounded-md ${lleno ? 'bg-brand-bg text-brand-ink' : 'border border-dashed border-brand-border text-brand-gray'}`}>
            <Icon size={13} />
          </span>
        );
      })}
    </span>
  );
};

const FilaPuesto = ({ puesto, equipos, onOpen }) => {
  const r = resumenPuesto(puesto, equipos);
  const personas = (puesto.personas ?? []).map(p => p.nombre || p.correo).join(', ');
  const estado = r.conFalla > 0
    ? { txt: textoFalla(r), cls: r.fuera ? 'text-rose-700 font-semibold' : 'text-amber-800 font-semibold', icon: true }
    // Mismo orden que resumenPuesto (y que Inicio): falla > falta algo > mantenimiento vencido
    : r.faltan.length ? { txt: textoFaltan(r.faltan), cls: 'text-amber-800' }
      : r.vencido ? { txt: 'Mant. vencido', cls: 'text-rose-700 font-medium' }
        : r.mant ? { txt: `Mant. ${formatFecha(r.mant.proximaFecha)}`, cls: 'text-brand-gray' }
          : { txt: equipos.length ? `${equipos.length} equipo${equipos.length === 1 ? '' : 's'}` : 'Puesto vacío', cls: 'text-brand-gray' };

  return (
    <li>
      <button type="button" data-puesto={puesto.id} onClick={onOpen} aria-label={`${puesto.nombre}. ${estado.txt}`}
        className="w-full text-left grid grid-cols-[1fr_auto] lg:grid-cols-[minmax(0,1.6fr)_110px_auto_150px_16px] items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-brand-bg/70 focus-visible:bg-brand-bg/70 transition-colors">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-brand-ink leading-snug line-clamp-2 break-words" title={puesto.nombre}>{puesto.nombre}</span>
          <span className="block text-xs text-brand-gray truncate">{personas || 'Sin persona asignada'}</span>
        </span>
        <span className="hidden lg:block font-mono text-xs text-brand-slate truncate">{r.principal?.numeroInventario ?? '—'}</span>
        <span className="col-span-2 lg:col-span-1 row-start-2 lg:row-start-auto"><TiraCasillas puesto={puesto} equipos={equipos} /></span>
        <span className={`row-start-1 col-start-2 lg:row-start-auto lg:col-start-auto text-xs text-right lg:text-left flex items-center justify-end lg:justify-start gap-1 ${estado.cls}`}>
          {estado.icon && <AlertTriangle size={12} aria-hidden="true" />}<span className="truncate">{estado.txt}</span>
        </span>
        <ChevronRight size={16} className="hidden lg:block text-brand-gray" aria-hidden="true" />
      </button>
    </li>
  );
};

// Fila de un puesto archivado: cuándo, por qué y quién lo usaba (el "portátiles backup").
const FilaArchivado = ({ puesto, equipos, onOpen }) => {
  const principal = equipos.find(e => e.categoria === 'CPU' || e.categoria === 'Laptops');
  const cuando = puesto.archivadoAt?.toDate ? formatFecha(puesto.archivadoAt.toDate()) : '';
  const detalle = [puesto.archivadoMotivo, puesto.archivadoPersonas && `Última persona: ${puesto.archivadoPersonas}`].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" data-puesto={puesto.id} onClick={onOpen} aria-label={`${puesto.nombre}, archivado${cuando ? ` el ${cuando}` : ''}. Abrir hoja de vida`}
        className="w-full grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.4fr)_120px_minmax(0,1.6fr)_16px] items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-brand-bg/70 transition-colors">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-brand-ink leading-snug line-clamp-2 break-words" title={puesto.nombre}>{puesto.nombre}</span>
          <span className="block text-xs text-brand-gray truncate">{grupoDe(puesto).nombre} · {puesto.area}</span>
        </span>
        <span className="hidden md:block font-mono text-xs text-brand-slate truncate">{principal?.numeroInventario ?? '—'}</span>
        <span className="min-w-0 col-span-2 md:col-span-1 row-start-2 md:row-start-auto">
          <span className="block text-xs text-brand-slate truncate">{cuando ? `Archivado el ${cuando}` : 'Archivado'}</span>
          {detalle && <span className="block text-xs text-brand-gray truncate" title={detalle}>{detalle}</span>}
        </span>
        <ChevronRight size={16} className="hidden md:block text-brand-gray" aria-hidden="true" />
      </button>
    </li>
  );
};

const vistaDe = (ver) => (['pendientes', 'archivados'].includes(ver) ? ver : 'todos');

// La hoja abierta, la vista y la búsqueda están en la dirección (ver hooks/useNavegacion).
const PuestosScreen = ({ db, user, onBack, nav, onNavigate, onReflejar, onAtras }) => {
  const isAdmin = user.role === 'Administrador';
  const { items, loading: loadingItems } = useInventory(db, user);
  const { puestos, archivados, hayImportados, loading: loadingPuestos, ...actions } = usePuestos(db, user);
  const selectedId = nav.params.puestoId ?? null;
  const [term, setTerm] = useState(nav.params.q ?? '');
  const buscarRef = useRef(null);
  // 'todos' | 'pendientes' | 'archivados'
  const [vista, setVista] = useState(() => vistaDe(nav.params.ver));
  const soloPendientes = vista === 'pendientes';
  // Atrás, o llegar desde otro lado, trae su propia vista y búsqueda: las de antes no quedan puestas
  useEffect(() => {
    setTerm(nav.params.q ?? '');
    setVista(vistaDe(nav.params.ver));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por navegación
  }, [nav.n]);
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [importarOpen, setImportarOpen] = useState(false);
  const { show: showToast } = useToast();
  const loading = loadingItems || loadingPuestos;
  // Importar las hojas de Excel es de una sola vez: el botón desaparece después.
  const puedeImportar = isAdmin && !loading && !hayImportados && !yaImportado(puestos);

  const equiposPorPuesto = useMemo(() => {
    const map = new Map();
    for (const p of [...puestos, ...archivados]) map.set(p.id, equiposDelPuesto(items, p.id));
    return map;
  }, [items, puestos, archivados]);

  const pendientes = useMemo(
    () => new Set(puestos.filter(p => resumenPuesto(p, equiposPorPuesto.get(p.id) ?? []).pendiente).map(p => p.id)),
    [puestos, equiposPorPuesto],
  );

  const areas = useMemo(() => {
    const lista = puestos.filter(p => (!soloPendientes || pendientes.has(p.id)) && coincide(term, [
      ...camposPuesto(p), ...(equiposPorPuesto.get(p.id) ?? []).flatMap(e => [e.numeroInventario, e.numeroSerial]),
    ]));
    return agruparPuestos(lista);
  }, [puestos, term, soloPendientes, pendientes, equiposPorPuesto]);
  const hayResultados = areas.length > 0;

  const archivadosFiltrados = useMemo(() => {
    return archivados.filter(p => coincide(term, [
      ...camposPuesto(p), p.archivadoMotivo, ...(equiposPorPuesto.get(p.id) ?? []).flatMap(e => [e.numeroInventario, e.numeroSerial]),
    ]));
  }, [archivados, term, equiposPorPuesto]);

  const selected = puestos.find(p => p.id === selectedId) ?? archivados.find(p => p.id === selectedId);

  useEffect(() => { if (!selectedId) onReflejar({ ver: vista === 'todos' ? '' : vista, q: term.trim() }); }, [selectedId, vista, term, onReflejar]);
  const noExiste = !!selectedId && !loading && !selected;
  const visto = useRef(null); // si ya se estaba viendo (se eliminó o archivó) no es un enlace malo
  if (selected) visto.current = selectedId;
  useEffect(() => {
    if (!noExiste || visto.current === selectedId) return;
    showToast('Ese puesto no existe. Revisa el enlace');
    onNavigate('puestos', {}, { reemplazar: true, quieto: true });
  }, [noExiste, selectedId, showToast, onNavigate]);
  const abrir = (id) => onNavigate('puestos', { puestoId: id });
  const aLaLista = () => onNavigate('puestos', {}, { reemplazar: true, quieto: true });
  // Al volver de una hoja, el foco queda en su fila (la altura de la lista la recupera useNavegacion)
  const ultima = useRef(selectedId);
  useEffect(() => {
    if (!selectedId && ultima.current) document.querySelector(`[data-puesto="${CSS.escape(ultima.current)}"]`)?.focus({ preventScroll: true });
    ultima.current = selectedId;
  }, [selectedId]);

  const handleCrear = async (data) => {
    const id = await actions.savePuesto(data);
    setNuevoOpen(false);
    showToast(`Puesto "${data.nombre.trim()}" creado: llena sus casillas`);
    abrir(id);
  };

  // Eliminar desde la hoja: vuelve a la lista con aviso y Deshacer
  const handleEliminado = (puesto, deshacer) => {
    aLaLista();
    showToast(`Puesto "${puesto.nombre}" eliminado`, {
      ms: 10000,
      action: { label: 'Deshacer', onClick: async () => {
        try { await deshacer(); showToast(`"${puesto.nombre}" volvió con sus equipos`); }
        catch { showToast('No se pudo deshacer. Revisa tu conexión.'); }
      } },
    });
  };

  // Archivar (o pasar a otro puesto y archivar) desde la hoja: vuelve a la lista con aviso y Deshacer
  const handleArchivado = (puesto, mensaje, deshacer, alDeshacer) => {
    aLaLista();
    showToast(mensaje, {
      ms: 10000,
      action: { label: 'Deshacer', onClick: async () => {
        try { await deshacer(); showToast(alDeshacer); }
        catch { showToast('No se pudo deshacer. Revisa tu conexión.'); }
      } },
    });
  };

  const handleImportado = (resumen) => {
    setImportarOpen(false);
    if (resumen) showToast(`Hojas de vida importadas: ${resumen.puestos} puestos`);
  };

  return (
    <div className="min-h-screen bg-brand-bg font-sans">
      <div className="fixed inset-0 bg-glow pointer-events-none" />
      {/* En pantallas grandes se usa el ancho: lista en dos columnas y hoja más amplia */}
      <main className="relative z-10 max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {selected ? (
          <HojaDeVida key={selected.id} db={db} puesto={selected} equipos={equiposPorPuesto.get(selected.id) ?? []}
            items={items} puestos={puestos} isAdmin={isAdmin} actions={actions} onBack={() => onAtras()} volverA={nav.desde && nav.desde !== 'puestos' ? TITULOS[nav.desde] ?? 'Inicio' : 'Puestos'}
            onVerEquipo={(id) => onNavigate('dashboard', { equipoId: id })} onEliminado={handleEliminado} onArchivado={handleArchivado} />
        ) : (
          <>
            <header className="flex items-center justify-between gap-4 mb-5">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                {onBack && <button onClick={onBack} aria-label="Volver al inventario" title="Volver al inventario"
                  className="w-11 h-11 raton:w-10 raton:h-10 flex items-center justify-center vidrio rounded-xl transition text-brand-slate hover:text-brand-ink flex-shrink-0">
                  <ArrowLeft size={18} />
                </button>}
                <div className="min-w-0">
                  <h1 className="text-xl font-bold text-brand-ink">Puestos de trabajo</h1>
                  <p className="text-xs text-brand-gray mt-0.5">
                    {loading ? 'Cargando…' : `${puestos.length} puesto${puestos.length === 1 ? '' : 's'} · la hoja de vida de cada uno, al día con el inventario`}
                  </p>
                </div>
              </div>
              {isAdmin && (
                <div className="flex items-center gap-2 flex-shrink-0">
                  {puedeImportar && (
                    <button onClick={() => setImportarOpen(true)} aria-label="Importar hojas de vida" title="Importar hojas de vida"
                      className="flex items-center justify-center gap-2 min-w-11 vidrio text-brand-slate hover:text-brand-ink text-sm font-medium px-3 h-11 raton:h-10 rounded-xl transition">
                      <FileUp size={15} /> <span className="hidden sm:inline">Importar hojas de vida</span>
                    </button>
                  )}
                  <button onClick={() => setNuevoOpen(true)} aria-label="Nuevo puesto"
                    className="flex items-center justify-center gap-2 min-w-11 vidrio-naranja text-sm font-semibold px-3 sm:px-4 h-11 raton:h-10 rounded-xl transition">
                    <Plus size={15} /> <span className="hidden sm:inline">Nuevo puesto</span>
                  </button>
                </div>
              )}
            </header>

            {loading ? (
              <div className="flex flex-col items-center gap-3 py-16 text-brand-gray">
                <Loader2 size={24} className="animate-spin text-brand-ember" />
                <span className="text-sm">Cargando puestos…</span>
              </div>
            ) : puestos.length === 0 && archivados.length === 0 ? (
              <div className="bg-white border border-brand-border rounded-2xl shadow-card">
                <EmptyState icon={<Monitor size={30} />} title="Aún no hay puestos registrados."
                  action={isAdmin && (puedeImportar
                    ? <Button size="sm" onClick={() => setImportarOpen(true)}>Importar hojas de vida</Button>
                    : <Button size="sm" onClick={() => setNuevoOpen(true)}>Crear el primero</Button>)} />
              </div>
            ) : (
              <>
                <div className="flex flex-col md:flex-row md:items-center gap-3 mb-5">
                  <div className="relative flex-1 md:max-w-md">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
                    <input ref={buscarRef} value={term} onChange={e => setTerm(e.target.value)} placeholder="Buscar puesto, persona o Nº"
                      aria-label="Buscar puesto, persona, equipo de trabajo o Nº de inventario"
                      className={`w-full bg-white border border-brand-border text-brand-ink placeholder-brand-gray pl-9 ${term ? 'pr-12' : 'pr-2'} h-11 raton:h-10 rounded-xl text-base raton:text-sm focus:outline-none focus:ring-2 focus:ring-[#B86E00] transition shadow-sm`} />
                    {term && (
                      <button type="button" onClick={() => { setTerm(''); buscarRef.current?.focus(); }} aria-label="Limpiar búsqueda"
                        className="absolute right-0 raton:right-1 top-1/2 -translate-y-1/2 w-11 h-11 raton:w-8 raton:h-8 flex items-center justify-center rounded-lg text-brand-gray hover:text-brand-ink">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div role="radiogroup" aria-label="Mostrar" onKeyDown={teclasRadio} className="flex gap-1 p-1 vidrio rounded-xl w-full md:w-fit">
                    {[['todos', `Todos · ${puestos.length}`], ['pendientes', `Pendientes · ${pendientes.size}`], ['archivados', `Archivados · ${archivados.length}`]].map(([v, label]) => (
                      <button key={v} type="button" role="radio" aria-checked={vista === v} tabIndex={tabRadio(vista === v)} onClick={() => setVista(v)}
                        className={`h-11 raton:h-8 px-0.5 min-[360px]:px-1.5 sm:px-3 flex-auto justify-center rounded-lg text-xs min-[360px]:text-[13px] sm:text-sm font-medium transition whitespace-nowrap flex items-center gap-1.5 ${vista === v ? 'bg-brand-ink text-white' : 'text-brand-slate hover:text-brand-ink'}`}>
                        {v === 'archivados' && <Archive size={13} className="hidden sm:block" aria-hidden="true" />}{label}
                      </button>
                    ))}
                  </div>
                </div>

                {soloPendientes && (
                  <p className="-mt-2 mb-4 text-xs text-brand-slate">Pendiente: tiene un equipo con falla o en mantenimiento, le falta CPU, monitor, teclado o mouse, o su mantenimiento venció.</p>
                )}
                {vista === 'archivados' && (
                  archivadosFiltrados.length === 0 ? (
                    <div className="bg-white border border-brand-border rounded-2xl">
                      <EmptyState icon={<Archive size={26} />}
                        title={term ? 'Ningún puesto archivado coincide.' : 'Aún no hay puestos archivados. Cuando un portátil o puesto deje de usarse, archívalo desde su hoja de vida: queda aquí con todo su historial.'}
                        action={term ? <Button variant="secondary" size="sm" onClick={() => setTerm('')}>Limpiar búsqueda</Button> : null} />
                    </div>
                  ) : (
                    <section aria-label="Puestos archivados" className="bg-white border border-brand-border rounded-2xl shadow-card overflow-clip">
                      <header className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-brand-border bg-brand-bg/50">
                        <h2 className="text-sm font-semibold text-brand-ink">Archivados</h2>
                        <span className="text-xs text-brand-gray tabular-nums">{archivadosFiltrados.length} puesto{archivadosFiltrados.length === 1 ? '' : 's'} · el último archivado primero</span>
                      </header>
                      <ul className="divide-y divide-brand-border">
                        {archivadosFiltrados.map(p => (
                          <FilaArchivado key={p.id} puesto={p} equipos={equiposPorPuesto.get(p.id) ?? []} onOpen={() => abrir(p.id)} />
                        ))}
                      </ul>
                    </section>
                  )
                )}

                {vista !== 'archivados' && !hayResultados && (
                  <div className="bg-white border border-brand-border rounded-2xl">
                    <EmptyState icon={<Search size={26} />} title={soloPendientes && !term ? 'Ningún puesto tiene pendientes.' : 'Ningún puesto coincide.'}
                      action={<Button variant="secondary" size="sm" onClick={() => { setTerm(''); setVista('todos'); }}>Ver todos</Button>} />
                  </div>
                )}
                {vista !== 'archivados' && areas.map(({ area, grupos }) => (
                  <section key={area} className="mb-8" aria-labelledby={`area-${area}`}>
                    <h2 id={`area-${area}`} className="text-xs font-semibold text-brand-slate uppercase tracking-wider mb-3">
                      {area} <span className="text-brand-gray font-normal normal-case tracking-normal">· {grupos.reduce((s, g) => s + g.puestos.length, 0)} puesto{grupos.length === 1 && grupos[0].puestos.length === 1 ? '' : 's'}</span>
                    </h2>
                    <div className={grupos.length > 1 ? '2xl:columns-2 2xl:gap-4' : ''}>
                      {grupos.map(g => {
                        const pend = g.puestos.filter(p => pendientes.has(p.id)).length;
                        return (
                          <section key={g.nombre} aria-label={g.nombre} className="bg-white border border-brand-border rounded-2xl shadow-card overflow-clip mb-3 2xl:mb-4 break-inside-avoid">
                            <header className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-brand-border bg-brand-bg/50">
                              <h3 className="text-sm font-semibold text-brand-ink min-w-0 break-words">{g.nombre}</h3>
                              <span className="text-xs text-brand-gray text-right tabular-nums">
                                {g.puestos.length} puesto{g.puestos.length === 1 ? '' : 's'}
                                {pend > 0 && <span className="text-amber-800"> · {pend} con pendientes</span>}
                              </span>
                            </header>
                            <ul className="divide-y divide-brand-border">
                              {g.puestos.map(p => (
                                <FilaPuesto key={p.id} puesto={p} equipos={equiposPorPuesto.get(p.id) ?? []} onOpen={() => abrir(p.id)} />
                              ))}
                            </ul>
                          </section>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </>
            )}
          </>
        )}
      </main>

      <PuestoFormModal isOpen={nuevoOpen} onClose={() => setNuevoOpen(false)} onSave={handleCrear} puesto={null} puestos={puestos} />
      {isAdmin && (
        <ImportarHojasModal isOpen={importarOpen} onClose={handleImportado} items={items} onImportar={actions.importarHojas} />
      )}
    </div>
  );
};

export default PuestosScreen;
