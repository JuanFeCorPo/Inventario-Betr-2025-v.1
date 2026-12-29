import { memo, useState, useMemo, useRef, useEffect, useCallback, useDeferredValue } from 'react';
import { StatusDot, Initials, NewBadge, Dropdown, Spinner, EmptyState, Button, Skeleton } from '../components/ui';
import useToast from '../hooks/useToast';
import useMedia from '../hooks/useMedia';
import { teclasRadio, tabRadio } from '../hooks/usePopover';
import { coincide, camposEquipo } from '../utils/buscar';
import { AsignarVariosModal, TrasladarModal } from '../components/puestos/PuestoModals';
import {
  PlusCircle, ListChecks, ChevronRight, ChevronDown, X, Wrench, Search, Menu,
  Package, ArrowLeft, ArrowUp, ArrowDown, ChevronsUpDown,
  Coffee, Cable, HardDrive, Mic, MemoryStick, Keyboard,
} from 'lucide-react';
import ItemFormModal from '../components/modals/ItemFormModal';
import ImportModal   from '../components/modals/ImportModal';
import CargadoresModal from '../components/modals/CargadoresModal';
import PreviewModal  from '../components/modals/PreviewModal';
import ReportModal   from '../components/modals/ReportModal';
import { CambiarEstadoModal, DeactivateModal, DeleteConfirmModal } from '../components/modals/OtherModals';
import useInventory   from '../hooks/useInventory';
import usePuestos     from '../hooks/usePuestos';
import useEncargados  from '../hooks/useEncargados';
import { useTicketsPendientes } from '../hooks/useTickets';
import { puedeAnadir } from '../utils/roles';
import { STATUS_DOT } from '../config/constants';
import { exportInventory, normalize } from '../utils/excel';
import EquipmentAgeChart from '../components/EquipmentAgeChart';
import HoyBand from '../components/inicio/HoyBand';
import CategoryMosaic from '../components/CategoryMosaic';
import CompletarHojasModal from '../components/modals/CompletarHojasModal';
import { saleAlQuedar } from '../utils/puestos';
import DataActions from '../components/DataActions';
import { CATEGORY_ICONS } from '../config/categoryIcons';

// La categoría es muy genérica ("Otros", "Electrodomésticos") para elegir un
// ícono representativo — antes de caer en el de categoría, se intenta
// reconocer el equipo puntual por palabras clave en su nombre.
const ITEM_ICON_RULES = [
  { test: /destornillador|desarmador|kit de herramientas|\bherramienta/, icon: Wrench },
  { test: /cafetera/,                                                    icon: Coffee },
  { test: /extension|regleta|multitoma/,                                 icon: Cable },
  { test: /disco duro|disco externo|\bhdd\b|\bssd\b/,                    icon: HardDrive },
  { test: /micro ?sd|tarjeta de memoria|memoria.*sd/,                    icon: MemoryStick },
  { test: /microfono/,                                                   icon: Mic },
  { test: /teclado/,                                                     icon: Keyboard },
];

const CategoryIcon = ({ categoria, nombre, ...props }) => {
  const normNombre = normalize(nombre);
  const rule = ITEM_ICON_RULES.find(({ test }) => test.test(normNombre));
  const Icon = rule?.icon ?? CATEGORY_ICONS[categoria] ?? Package;
  return <Icon {...props} />;
};

// ── Columnas ordenables de la tabla ──────────
const TABLE_COLUMNS = [
  { key: 'nombre',           label: 'Nombre' },
  { key: 'estado',           label: 'Estado', center: true },
  { key: 'numeroInventario', label: 'Nº Inv' },
  { key: 'categoria',        label: 'Categoría' },
  { key: 'personaEncargada', label: 'Encargado', responsive: 'hidden lg:table-cell' },
];


const STATUS_FILTERS = ['Activos', 'Disponible', 'En Uso', 'En Mantenimiento', 'Fuera de Servicio', { value: 'Detenidos', label: 'Mant. o fuera de servicio' }, { value: 'Sin persona', label: 'En uso sin persona' }, 'De Baja', 'Todos'];

// ── Fila de tabla (desktop) ──────────────────
// `elegido`: true/false mientras se eligen varios; undefined = tocar abre la ficha.
const EquipoRow = memo(({ item, onAction, elegido, onElegir }) => (
  <tr className={`border-b border-brand-border transition-colors cursor-pointer ${elegido ? 'bg-brand-orange/10' : 'hover:bg-brand-bg/60 active:bg-brand-bg'}`}
    onClick={() => (elegido === undefined ? onAction('preview', item) : onElegir([item], !elegido))}>
    <td className="px-4 py-3 font-semibold text-brand-ink text-sm min-w-[160px]">
      <div className="flex items-center gap-2">
        {elegido !== undefined && <input type="checkbox" tabIndex={-1} aria-hidden="true" readOnly checked={elegido} className="w-4 h-4 pointer-events-none flex-shrink-0 accent-[#1C2B35]" />}
        <CategoryIcon categoria={item.categoria} nombre={item.nombre} size={15} className="text-brand-gray flex-shrink-0" />
        {/* El clic sube a la fila; el botón es para teclado y lector de pantalla */}
        <button type="button" {...(elegido === undefined ? {} : { role: 'checkbox', 'aria-checked': elegido })}
          aria-label={`${item.nombre}, ${item.numeroInventario || 'sin número'}${elegido === undefined ? '. Ver detalle' : ''}`} className="line-clamp-2 break-words text-left font-semibold rounded min-h-11 raton:min-h-0 -my-3 raton:my-0">{item.nombre}</button>
      </div>
    </td>
    <td className="px-4 py-3 text-center">
      <div className="flex items-center justify-center gap-1.5 flex-wrap">
        <StatusDot status={item.estado} />
        {item.condicion === 'Nuevo' && <NewBadge />}
      </div>
    </td>
    <td className="px-4 py-3 text-brand-slate text-sm font-mono"><span className="block w-max max-w-[180px] break-words">{item.numeroInventario}</span></td>
    <td className="px-4 py-3 text-brand-slate text-sm whitespace-nowrap">{item.categoria}</td>
    <td className="hidden lg:table-cell px-4 py-3 max-w-[220px]">
      <Initials name={item.personaEncargada} />
    </td>
  </tr>
));
EquipoRow.displayName = 'EquipoRow';

// ── Tarjeta móvil ─────────────────────────────
const EquipoCard = memo(({ item, onAction, elegido, onElegir }) => (
  <button type="button" {...(elegido === undefined ? {} : { role: 'checkbox', 'aria-checked': elegido })}
    onClick={() => (elegido === undefined ? onAction('preview', item) : onElegir([item], !elegido))}
    className={`w-full flex items-center justify-between px-4 py-3.5 text-left border rounded-xl shadow-sm transition-colors ${elegido ? 'bg-brand-orange/10 border-brand-orange/50' : 'bg-white border-brand-border hover:bg-brand-bg/50'}`}>
    <div className="flex items-center gap-3 min-w-0">
      {elegido !== undefined && <input type="checkbox" tabIndex={-1} aria-hidden="true" readOnly checked={elegido} className="w-4 h-4 pointer-events-none flex-shrink-0 accent-[#1C2B35]" />}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <CategoryIcon categoria={item.categoria} nombre={item.nombre} size={13} className="text-brand-gray flex-shrink-0" />
          <p className="font-semibold text-brand-ink text-sm leading-snug line-clamp-2 break-words">{item.nombre}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
          <span className="text-xs font-mono font-semibold text-brand-slate bg-brand-bg px-1.5 py-0.5 rounded">{item.numeroInventario}</span>
          <StatusDot status={item.estado} />
          {item.condicion === 'Nuevo' && <NewBadge />}
        </div>
      </div>
    </div>
    {elegido === undefined && <ChevronRight size={16} className="text-brand-gray flex-shrink-0" />}
  </button>
));
EquipoCard.displayName = 'EquipoCard';

// Una lista larga se pinta por tramos: al acercarse al final, el siguiente aparece solo.
const TRAMO = 150;
const MostrarMas = ({ faltan, onMas }) => {
  const ref = useRef(null);
  const mas = useRef(onMas);
  mas.current = onMas;
  useEffect(() => {
    const o = new IntersectionObserver(([x]) => { if (x.isIntersecting) mas.current(); }, { rootMargin: '1000px 0px' });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [faltan]);
  return <div ref={ref} className="flex justify-center py-4"><Button variant="secondary" size="sm" onClick={onMas}>Mostrar más ({faltan})</Button></div>;
};

// ── Línea de estado del inventario ───────────
// Una sola línea en vez de 6 tarjetas: cada cifra filtra (tocar la activa vuelve a "Activos").
// Sus puntos de color son la leyenda del mosaico.
const ESTADOS_LINEA = [
  { key: 'Activos',           label: 'activos',           stat: 'total' },
  { key: 'Disponible',        label: 'disponibles',       stat: 'disponibles' },
  { key: 'En Uso',            label: 'en uso',            stat: 'enUso' },
  { key: 'En Mantenimiento',  label: 'en mantenimiento',  stat: 'enMantenimiento' },
  { key: 'Fuera de Servicio', label: 'fuera de servicio', stat: 'fueraServicio' },
  { key: 'De Baja',           label: 'de baja',           stat: 'deBaja' },
];
const LineaEstado = ({ stats, activo, onToggle, loading }) => (
  <div role="radiogroup" aria-label="Filtrar por estado" onKeyDown={teclasRadio} className="flex flex-wrap items-center gap-1">
    {ESTADOS_LINEA.map(({ key, label, stat }, i) => {
      const sel = activo === key;
      const alerta = key === 'Fuera de Servicio' && stats[stat] > 0;
      return (
        <button key={key} type="button" role="radio" aria-checked={sel} onClick={() => onToggle(key)}
          tabIndex={tabRadio(sel, ESTADOS_LINEA.some(e => e.key === activo), i)}
          className={`flex items-center gap-1.5 h-11 raton:h-8 px-2.5 rounded-lg text-sm transition-colors ${sel ? 'bg-brand-ink text-white' : 'vidrio text-brand-slate hover:text-brand-ink'}`}>
          {key !== 'Activos' && <span className={`w-2 h-2 rounded-full ${STATUS_DOT[key]}`} aria-hidden="true" />}
          {loading ? <Skeleton className="w-6 h-4 rounded" /> : (
            <span className={`font-semibold tabular-nums ${sel ? '' : alerta ? 'text-rose-700' : 'text-brand-ink'}`}>{stats[stat]}</span>
          )}
          <span className={sel ? 'text-white/85' : ''}>{label}</span>
        </button>
      );
    })}
  </div>
);

// ── Dashboard principal ──────────────────────
// `nav` y sus funciones vienen de useNavegacion: el filtro y la ficha abierta están en la dirección.
const InventoryDashboard = ({ user, db, nav, onNavigate, onReflejar, onAtras }) => {
  const { filtro, equipoId: equipoInicial } = nav.params;
  const filtroNonce = nav.n;
  const isAdmin = user.role === 'Administrador';
  const anade = puedeAnadir(user.role);
  const { items, loading, saveItem, deleteItem, restoreItem, importItems, addNote, registrarEvento, completarCargadores } = useInventory(db, user);
  const { puestos, archivados, eliminados, loading: cargandoPuestos, trasladarEquipo, asignarEquipo, asignarVarios, darDeBaja, cambiarEstado, retirarEquipo, anularRegistro, registrarEvento: registrarEnPuesto, buscarFaltantes, completarHojas } = usePuestos(db, user);
  const { show: showToast } = useToast();
  const searchRef = useRef(null);
  const inventarioRef = useRef(null);
  const barraRef = useRef(null);
  const { encargados, addEncargado } = useEncargados(db);
  const [elegidos,       setElegidos]       = useState(null); // Set de ids mientras se eligen varios
  const [modal,          setModal]          = useState({ type: null, data: null });
  const [showImport,     setShowImport]     = useState(false);
  const [showCargadores, setShowCargadores] = useState(false);
  const [showHojas,      setShowHojas]      = useState(false);
  const [showReport,     setShowReport]     = useState(false);
  const [searchTerm,     setSearchTerm]     = useState('');
  const [filterCategory, setFilterCategory] = useState('Todos');
  const [filterStatus,   setFilterStatus]   = useState('Activos');
  const [mobileFilters,  setMobileFilters]  = useState(false);
  const [showAllList,    setShowAllList]    = useState(false);
  const [tope,           setTope]           = useState(TRAMO);
  const enTabla = useMedia('(min-width: 640px)');
  const termino = useDeferredValue(searchTerm); // la lista espera; lo que se escribe, no
  const [sortConfig,     setSortConfig]     = useState({ key: 'nombre', direction: 'asc' });

  const toggleSort = (key) => setSortConfig(prev =>
    prev.key === key ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' }
  );

  // Tocar otra vez la tarjeta activa quita el filtro y vuelve a "Activos"
  const toggleStatus = (estado) => setFilterStatus(prev => (prev === estado && estado !== 'Activos' ? 'Activos' : estado));

  // La ficha de un equipo tiene dirección propia: recargar la vuelve a abrir y Atrás la cierra
  const rutaFicha = nav.params.equipoId ?? null;
  const openModal  = (type, data = null) => {
    setModal({ type, data });
    if (type === 'preview' && data?.id !== rutaFicha) onNavigate('dashboard', { equipoId: data.id }, { quieto: true });
  };
  const ultimaAccion = useRef(openModal);
  ultimaAccion.current = openModal;
  const alTocar = useCallback((type, item) => ultimaAccion.current(type, item), []);
  const closeModal = () => {
    setModal({ type: null, data: null });
    if (rutaFicha) onAtras();
  };
  // Cancelar algo que se abrió desde la ficha vuelve a la ficha
  const volverAFicha = () => { if (modal.data && rutaFicha) setModal(m => ({ ...m, type: 'preview', desde: m.type })); else closeModal(); };
  // Un cambio con Deshacer
  const avisarConDeshacer = (mensaje, deshacer, alDeshacer) => showToast(mensaje, {
    action: { label: 'Deshacer', onClick: async () => {
      try { await deshacer(); showToast(alDeshacer); }
      catch { showToast('No se pudo deshacer. Revisa tu conexión e inténtalo de nuevo.'); }
    } },
  });
  // Si venías de editar desde el detalle, vuelve ahí en vez de mandarte a la
  // lista completa — con muchos equipos, tener que rebuscarlo era tedioso.
  const handleSave = async (data, motivoEstado, { puesto = null, otro = false } = {}) => {
    const wasEdit = modal.type === 'edit';
    const enPuesto = wasEdit ? puestoDe(liveModalData) : null;
    if (saleAlQuedar(data.estado, enPuesto)) {
      const equipo = liveModalData;
      const { estado, ...resto } = data;
      const deshacer = await retirarEquipo(enPuesto, equipo, { estado, motivo: motivoEstado });
      await saveItem(resto);
      volverAFicha();
      avisarConDeshacer(`${equipo.nombre} salió de ${enPuesto.nombre} y quedó ${estado}`, deshacer, `${equipo.nombre} volvió a ${enPuesto.nombre}`);
      return;
    }
    const guardado = await saveItem(data, motivoEstado);
    if (wasEdit) { volverAFicha(); showToast('Cambios guardados'); return; }
    let mensaje = `${guardado.nombre} añadido`;
    if (puesto) {
      // El equipo ya quedó creado: si falla el puesto, no se repite el equipo, se asigna después
      try { await asignarEquipo(puesto, guardado); mensaje += ` en ${puesto.nombre}`; }
      catch (e) { console.error(e); mensaje += ', pero no se pudo asignar al puesto. Hazlo desde su ficha'; }
    }
    if (!otro) closeModal();
    showToast(mensaje, otro ? {} : { action: { label: 'Ver ficha', onClick: () => onNavigate('dashboard', { equipoId: guardado.id }, { quieto: true }) } });
  };
  const handleDeactivate = async (motivo, fecha) => {
    const item = liveModalData;
    const puesto = puestoDe(item);
    const deshacer = await darDeBaja([{ item, puesto }], { motivo, fecha });
    closeModal();
    avisarConDeshacer(`${item.nombre} dado de baja${puesto ? `. Salió de ${puesto.nombre}` : ''}`, deshacer, `${item.nombre} volvió al inventario`);
  };
  const handleDelete = async () => {
    const nombre = modal.data.nombre;
    const backup = await deleteItem(modal.data.id);
    closeModal();
    // Sin respaldo = el equipo ya no existía (otro usuario lo eliminó antes): no hay nada que deshacer
    if (!backup) { showToast(`${nombre} ya no estaba en el inventario`); return; }
    avisarConDeshacer(`${nombre} eliminado`, () => restoreItem(backup), `${nombre} restaurado`);
  };

  const deshecho = 'Se quitó el registro';
  // En un puesto en uso, lo que se registra en el equipo queda también en la hoja del puesto
  const handleEvento = async (item, ev) => {
    const puesto = puestoDe(item);
    if (!puesto || puesto.archivado) return avisarConDeshacer('Guardado en la ficha del equipo', await registrarEvento(item, ev), deshecho);
    return avisarConDeshacer(`Guardado en la ficha y en la hoja de ${puesto.nombre}`, await registrarEnPuesto(puesto, ev, item, { desdeEquipo: true }), deshecho);
  };
  const handleAnular = async (item, registro, motivo) =>
    avisarConDeshacer('Registro anulado', await anularRegistro(registro, motivo, { equipo: item }), 'El registro vuelve a contar');

  const puestosPorId = useMemo(() => new Map([...puestos, ...archivados].map(p => [p.id, p])), [puestos, archivados]);
  const puestoDe = (item) => puestosPorId.get(item?.puestoId) ?? null;
  const abrirPuesto = (puesto) => onNavigate('puestos', { puestoId: puesto.id });
  // Trasladar, o asignar si no está en ningún puesto: las dos quedan en las hojas de vida y se pueden deshacer
  const handleTrasladar = async (destino, motivo) => {
    const equipo = liveModalData;
    const origen = puestoDe(equipo);
    const deshacer = origen ? await trasladarEquipo(origen, destino, equipo, motivo) : await asignarEquipo(destino, equipo);
    openModal('preview', equipo);
    avisarConDeshacer(`${equipo.nombre} ahora está en ${destino.nombre}`, deshacer, 'Se deshizo el cambio de puesto');
  };

  // ── Elegir varios y cambiarles el estado juntos ──
  // Solo cuentan los que siguen existiendo; se puede cambiar de filtro sin perder lo elegido
  const listaElegidos = useMemo(
    () => (elegidos ? items.filter(i => elegidos.has(i.id)).map(item => ({ item, puesto: puestosPorId.get(item.puestoId) ?? null })) : []),
    [items, elegidos, puestosPorId],
  );
  const elegir = useCallback((lista, si) => setElegidos(prev => {
    const s = new Set(prev);
    lista.forEach(i => (si ? s.add(i.id) : s.delete(i.id)));
    return s;
  }), []);
  const handleCambiarEstado = async ({ estado, motivo, fecha }) => {
    const lista = listaElegidos.filter(x => x.item.estado !== estado);
    const n = lista.length;
    const deshacer = estado === 'De Baja' ? await darDeBaja(lista, { motivo, fecha }) : await cambiarEstado(lista, estado, motivo);
    closeModal();
    setElegidos(null);
    const quienes = `${n} equipo${n === 1 ? '' : 's'}`;
    avisarConDeshacer(estado === 'De Baja' ? `${quienes} dado${n === 1 ? '' : 's'} de baja` : `${quienes} en ${estado}`, deshacer, 'Se deshizo el cambio de estado');
  };

  const handleAsignarVarios = async (destino, lista) => {
    const deshacer = await asignarVarios(destino, lista);
    closeModal();
    setElegidos(null);
    avisarConDeshacer(`${lista.length} equipo${lista.length === 1 ? '' : 's'} en ${destino.nombre}`, deshacer, 'Se deshizo el cambio de puesto');
  };
  const handleImportar = async (datos, hecho) => {
    const deshacer = await importItems(datos, hecho);
    const { creados: nuevos, actualizados: actualizar } = hecho;
    setShowImport(false);
    const partes = [nuevos.length && `${nuevos.length} creado${nuevos.length === 1 ? '' : 's'}`, actualizar.length && `${actualizar.length} actualizado${actualizar.length === 1 ? '' : 's'}`];
    avisarConDeshacer(`Importación lista: ${partes.filter(Boolean).join(' y ')}`, deshacer, 'Se deshizo la importación');
  };

  // El modal guarda una foto del equipo al abrirse; esto la refresca con
  // los datos en vivo de Firestore para que, ej., una nota nueva se vea
  // de inmediato en la trazabilidad sin tener que cerrar y reabrir.
  const liveModalData = useMemo(
    () => (modal.data ? items.find(i => i.id === modal.data.id) ?? modal.data : null),
    [items, modal.data],
  );

  // Al eliminar o dar de baja se avisa si alguien espera por ese equipo
  const { tickets: ticketsAbiertos } = useTicketsPendientes(db, ['delete', 'deactivate', 'estado'].includes(modal.type));
  const ticketsDelEquipo = modal.data ? ticketsAbiertos.filter(t => t.equipoId === modal.data.id) : [];

  const stats = useMemo(() => {
    const activos = items.filter(i => i.estado !== 'De Baja');
    return {
      total: activos.length,
      disponibles: activos.filter(i => i.estado === 'Disponible').length,
      enUso: activos.filter(i => i.estado === 'En Uso').length,
      enMantenimiento: activos.filter(i => i.estado === 'En Mantenimiento').length,
      fueraServicio: activos.filter(i => i.estado === 'Fuera de Servicio').length,
      deBaja: items.filter(i => i.estado === 'De Baja').length,
    };
  }, [items]);

  // Lleva la barra de filtros arriba, con los resultados justo debajo. Sin animación: se usa todo el día.
  const irALista = useCallback(() => requestAnimationFrame(() => barraRef.current?.scrollIntoView({ block: 'start' })), []);
  const buscar = (valor) => { if (!searchTerm && valor) irALista(); setSearchTerm(valor); };
  const elegirCategoria = (categoria) => { setFilterCategory(categoria); irALista(); };
  // Entrar a una lista es un paso del historial: Atrás vuelve a las categorías
  const abrirLista = (f) => onNavigate('dashboard', { filtro: { estado: filterStatus, ...f } }, { quieto: true });

  // Un aviso de la campana ("3 portátiles fuera de servicio") llega con un filtro: se aplica y se baja al inventario
  // Sin filtro (pestaña Inicio, o Atrás), todo vuelve al comienzo.
  useEffect(() => {
    if (equipoInicial) return;
    const f = filtro ?? {};
    setFilterCategory(f.categoria ?? 'Todos');
    setFilterStatus(f.estado ?? 'Activos');
    setSearchTerm(f.termino ?? '');
    setShowAllList(!!f.lista || f.categoria === 'Todos' || !!f.termino); // con término: al borrarlo se sigue en la lista
    setModal(m => (m.type === 'preview' ? { type: null, data: null } : m)); // Atrás cierra la ficha
    if (filtro && !nav.volviendo) irALista();
    if (!nav.volviendo) setElegidos(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez por navegación
  }, [filtroNonce]);

  // Lo que se está viendo queda en la dirección, para recargar y volver
  useEffect(() => {
    if (!equipoInicial) onReflejar({ filtro: { categoria: filterCategory === 'Todos' ? '' : filterCategory, estado: filterStatus, termino: searchTerm.trim(), lista: showAllList } });
  }, [equipoInicial, filterCategory, filterStatus, searchTerm, showAllList, onReflejar]);

  // Desde el buscador global se llega con un equipo: se abre su ficha cuando cargan los datos
  const abierto = useRef(null);
  useEffect(() => {
    if (!equipoInicial || loading || cargandoPuestos || abierto.current === filtroNonce) return;
    abierto.current = filtroNonce;
    const item = items.find(i => i.id === equipoInicial);
    if (item) setModal({ type: 'preview', data: item });
    else { showToast('Ese equipo ya no está en el inventario'); onAtras(); }
  }, [equipoInicial, filtroNonce, loading, cargandoPuestos, items, showToast, onAtras]);

  const categorias = useMemo(() => ['Todos', ...new Set(items.map(i => i.categoria))], [items]);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const catOk    = filterCategory === 'Todos' || item.categoria === filterCategory;
      const statusOk = filterStatus === 'Todos' ? true : filterStatus === 'Activos' ? item.estado !== 'De Baja'
        : filterStatus === 'Detenidos' ? ['En Mantenimiento', 'Fuera de Servicio'].includes(item.estado)
        : filterStatus === 'Sin persona' ? item.estado === 'En Uso' && !item.personaEncargada?.trim() : item.estado === filterStatus;
      const searchOk = coincide(termino, camposEquipo(item, puestosPorId.get(item.puestoId)));
      return catOk && statusOk && searchOk;
    }).sort((a, b) => {
      const dir = sortConfig.direction === 'asc' ? 1 : -1;
      const va  = (a[sortConfig.key] ?? '').toString();
      const vb  = (b[sortConfig.key] ?? '').toString();
      return va.localeCompare(vb, 'es', { numeric: true }) * dir;
    });
  }, [items, filterCategory, filterStatus, termino, sortConfig, puestosPorId]);
  useEffect(() => { setTope(TRAMO); }, [filterCategory, filterStatus, termino, sortConfig]);
  const pintados = filteredItems.slice(0, tope);
  const faltan = filteredItems.length - pintados.length;

  // Mosaico cuando no hay categoría ni búsqueda; la lista completa es opt-in.
  const showMosaic = filterCategory === 'Todos' && !searchTerm.trim() && !showAllList;
  const backToMosaic = () => { abrirLista({}); irALista(); };

  const hasFilters = searchTerm !== '' || filterCategory !== 'Todos' || filterStatus !== 'Activos';
  const clearFilters = () => { setSearchTerm(''); setFilterCategory('Todos'); setFilterStatus('Activos'); setShowAllList(false); setElegidos(null); };
  // Exportar baja la vista filtrada si hay filtros; sin filtros, todo el inventario (sirve de plantilla de importación)
  const exportItems = hasFilters ? filteredItems : items;
  const exportLabel = hasFilters ? `Exportar vista (${filteredItems.length})` : `Exportar todo (${items.length})`;
  const exportTitle = hasFilters ? 'Descarga en Excel lo que estás viendo' : 'Descarga todo el inventario en Excel, incluidos los equipos dados de baja';
  const dataActions = (
    <DataActions isAdmin={isAdmin} exportLabel={exportLabel} exportTitle={exportTitle}
      onExport={() => exportInventory(exportItems)} onImport={() => setShowImport(true)} onReport={() => setShowReport(true)} onCargadores={() => setShowCargadores(true)} onHojas={() => setShowHojas(true)} />
  );

  // Atajo: "N" añade ("/" abre el buscador de toda la app, ver AppShell). Se ignoran al escribir en un campo y con un modal abierto.
  const modalOpen = modal.type !== null || showImport || showReport || showCargadores || showHojas;
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || modalOpen) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if (document.querySelector('.modal-overlay[data-state="open"]')) return;
      if (anade && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); openModal('add'); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const todosElegidos = !!elegidos && filteredItems.length > 0 && filteredItems.every(i => elegidos.has(i.id));
  const emptyResults = (
    <EmptyState icon={<Search size={28} />} title="No hay equipos con estos filtros."
      action={hasFilters && <Button variant="secondary" size="sm" onClick={clearFilters}>Limpiar filtros</Button>} />
  );

  return (
    <main className="relative text-brand-ink font-sans">
      <div className="fixed inset-0 bg-glow pointer-events-none" aria-hidden="true" />

      <div className="relative z-10 max-w-[1400px] 2xl:max-w-[1600px] min-[2200px]:max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">

        {/* ── Hoy: lo que pide acción ─────────── */}
        <HoyBand db={db} user={user} items={items} loading={loading} onNavigate={onNavigate} onAviso={showToast} />

        {/* ── Inventario ─────────────────────── */}
        <section ref={inventarioRef} aria-labelledby="inventario-titulo" className="scroll-mt-4">
        <div className="mb-3">
          {/* relative: en celular el menú "Datos" se abre desde el borde derecho de la fila */}
          <div className="relative flex items-center justify-between gap-4 mb-2">
          <h2 id="inventario-titulo" className="text-lg font-bold text-brand-ink">Inventario</h2>
          <div className="flex items-center gap-2">
            {dataActions}
            {anade && <button onClick={() => openModal('add')} aria-label="Añadir equipo" title="Añadir equipo (N)"
              className="flex items-center justify-center gap-2 min-w-11 vidrio-naranja text-sm font-semibold px-3 sm:px-4 h-11 raton:h-10 rounded-xl transition">
              <PlusCircle size={15} aria-hidden="true" /> <span className="hidden sm:inline">Añadir equipo</span>
            </button>}
          </div>
          </div>
          <LineaEstado stats={stats} activo={filterStatus} onToggle={toggleStatus} loading={loading} />
        </div>

        <div className="min-w-0">

        <div ref={barraRef} className="scroll-mt-2" />
        {/* ── Filtros: solo dentro de una lista. En el mosaico se busca con la barra de arriba (toda la app),
            se entra por la categoría y se filtra con la línea de estado ── */}
        {!showMosaic && (
        <div className="bg-white border border-brand-border rounded-2xl p-3 sm:p-4 mb-4 shadow-card sticky top-2 z-20">
          {/* Barra superior siempre visible */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" />
              <input ref={searchRef} type="text" value={searchTerm} onChange={e => buscar(e.target.value)}
                aria-label="Filtrar el inventario por nombre, Nº, serial, puesto o persona" placeholder={filterCategory === 'Todos' ? 'Filtrar la lista' : `Filtrar en ${filterCategory}`}
                className={`${searchTerm ? 'pr-11' : 'pr-3'} w-full bg-brand-bg border border-brand-border text-brand-ink placeholder-brand-gray text-base raton:text-sm pl-9 py-2.5 rounded-xl truncate focus:outline-none focus:ring-2 focus:ring-[#B86E00] transition`} />
              {searchTerm && (
                <button type="button" onClick={() => { setSearchTerm(''); searchRef.current?.focus(); }} aria-label="Limpiar búsqueda" className="animate-fade-in absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-brand-gray hover:text-brand-ink">
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Toggle filtros en móvil */}
            <button onClick={() => setMobileFilters(p => !p)} aria-label="Mostrar filtros" aria-expanded={mobileFilters}
              className="md:hidden flex items-center justify-center gap-1.5 vidrio text-brand-slate text-sm min-w-11 h-11 px-3 rounded-xl transition flex-shrink-0">
              <Menu size={15} />
              {(filterCategory !== 'Todos' || filterStatus !== 'Activos') && (
                <span className="w-1.5 h-1.5 bg-brand-orange rounded-full" />
              )}
            </button>

            {/* Dropdowns en desktop */}
            <div className="hidden md:flex items-center gap-2">
              <Dropdown label="Categoría" value={filterCategory} onChange={elegirCategoria} options={categorias} />
              <Dropdown label="Estado" value={filterStatus} onChange={setFilterStatus} options={STATUS_FILTERS} />
            </div>

          </div>

          {/* Filtros expandibles en móvil */}
          {mobileFilters && (
            <div className="md:hidden mt-3 pt-3 border-t border-brand-border flex flex-col gap-2 animate-reveal">
              <Dropdown label="Categoría" value={filterCategory} onChange={elegirCategoria} options={categorias} />
              <Dropdown label="Estado" value={filterStatus} onChange={setFilterStatus} options={STATUS_FILTERS} />
              <p className="text-xs text-brand-gray text-right">
                {filteredItems.length} equipo{filteredItems.length !== 1 ? 's' : ''}
              </p>
            </div>
          )}
        </div>
        )}

        {/* ── Mosaico de categorías (primer nivel) ── */}
        {showMosaic && (loading
          ? <CategoryMosaic loading />
          : filteredItems.length === 0
            ? <div className="bg-white border border-brand-border rounded-2xl shadow-card">{emptyResults}</div>
            : <CategoryMosaic items={filteredItems} onSelect={(categoria) => abrirLista({ categoria })} onShowAll={() => abrirLista({ lista: true })} />)}

        {/* ── Fila de la lista: dónde estás + acciones de datos ── */}
        {!showMosaic && (
          <div className="flex flex-wrap items-center gap-2 mb-3 px-1 animate-reveal">
            {!searchTerm ? (<>
              <button type="button" onClick={backToMosaic} aria-label="Volver a categorías"
                className="flex items-center justify-center gap-1.5 min-w-11 text-sm text-brand-slate hover:text-brand-ink px-3 h-11 raton:h-9 rounded-lg vidrio transition flex-shrink-0">
                <ArrowLeft size={15} aria-hidden="true" /> <span className="hidden min-[430px]:inline">Categorías</span>
              </button>
              <span className="hidden min-[430px]:inline text-brand-gray" aria-hidden="true">/</span>
              <p className="flex-1 basis-32 min-w-0 flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold text-brand-ink leading-tight">
                {filterCategory === 'Todos' ? 'Todos los equipos' : filterCategory}
                <span className="text-xs font-normal text-brand-gray tabular-nums whitespace-nowrap">· {filteredItems.length} equipo{filteredItems.length !== 1 ? 's' : ''}</span>
              </p>
            </>) : (
              <p className="text-xs text-brand-gray tabular-nums min-w-0 truncate">
                {filteredItems.length} resultado{filteredItems.length !== 1 ? 's' : ''} para «{searchTerm}»
              </p>
            )}
            {isAdmin && !loading && (elegidos || filteredItems.length > 0) && (
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                {elegidos && filteredItems.length > 0 && (
                  <Button variant="secondary" size="sm" onClick={() => elegir(filteredItems, !todosElegidos)}>{todosElegidos ? 'Quitar todos' : `Elegir los ${filteredItems.length}`}</Button>
                )}
                <Button variant="secondary" size="sm" aria-label={elegidos ? 'Cancelar selección' : 'Elegir varios'} onClick={() => setElegidos(elegidos ? null : new Set())} className="min-w-11 flex items-center justify-center gap-1.5">
                  {elegidos ? <X size={14} aria-hidden="true" /> : <ListChecks size={14} aria-hidden="true" />} <span className={elegidos ? 'hidden sm:inline' : ''}>{elegidos ? 'Cancelar selección' : 'Elegir varios'}</span>
                </Button>
              </div>
            )}
          </div>
        )}

        {!showMosaic && (<>
        <p role="status" className="sr-only">{loading ? '' : `${filteredItems.length} equipo${filteredItems.length !== 1 ? 's' : ''}`}</p>
        {/* ── Celular: tarjetas ───────────── */}
        {!enTabla && <div className="space-y-2">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-16 text-brand-gray">
              <Spinner />
              <span className="text-sm">Cargando equipos…</span>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-brand-border rounded-xl">{emptyResults}</div>
          ) : pintados.map(item => (
            <EquipoCard key={item.id} item={item} onAction={alTocar} elegido={elegidos?.has(item.id)} onElegir={elegir} />
          ))}
        </div>}

        {/* ── Desde 640 px: tabla ────────────── */}
        {enTabla && <div className="bg-white border border-brand-border rounded-2xl overflow-clip shadow-card">
          <div className="overflow-x-auto lg:overflow-visible">
            <table className="w-full text-left">
              <thead className="lg:sticky lg:top-[92px] z-10 bg-[#F7F8F9] shadow-[0_1px_0_#E8EAED]">
                <tr>
                  {TABLE_COLUMNS.map(({ key, label, center, responsive }) => {
                    const active   = sortConfig.key === key;
                    const SortIcon = active ? (sortConfig.direction === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
                    return (
                      <th key={key} aria-sort={active ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none'} className={`px-4 py-3.5 text-xs font-semibold text-brand-gray uppercase tracking-wider whitespace-nowrap ${center ? 'text-center' : ''} ${responsive ?? ''}`}>
                        <button type="button" onClick={() => toggleSort(key)}
                          className={`flex items-center gap-1 py-1.5 min-h-11 raton:min-h-0 -my-2.5 raton:-my-1.5 hover:text-brand-ink transition-colors ${center ? 'mx-auto' : ''} ${active ? 'text-brand-ink' : ''}`}>
                          {label}
                          <SortIcon size={12} className={active ? 'text-brand-ember' : 'text-brand-gray'} aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="5" className="text-center py-16 text-brand-gray">
                    <div className="flex flex-col items-center gap-3">
                      <Spinner />
                      <span className="text-sm">Cargando equipos…</span>
                    </div>
                  </td></tr>
                ) : filteredItems.length === 0 ? (
                  <tr><td colSpan="5">{emptyResults}</td></tr>
                ) : pintados.map(item => (
                  <EquipoRow key={item.id} item={item} onAction={alTocar} elegido={elegidos?.has(item.id)} onElegir={elegir} />
                ))}
              </tbody>
            </table>
          </div>
        </div>}
        {!loading && faltan > 0 && <MostrarMas faltan={faltan} onMas={() => setTope(n => n + TRAMO)} />}
        </>)}

        </div>

        {/* Planeación (cambia poco): plegada al final */}
        <details className="mt-6 group bg-white border border-brand-border rounded-2xl shadow-card">
          <summary className="flex items-center justify-between gap-2 px-4 py-3 cursor-pointer text-sm font-semibold text-brand-ink list-none rounded-2xl hover:bg-brand-bg/50">
            Antigüedad de los equipos
            <ChevronDown size={16} className="text-brand-gray transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-1 pb-1"><EquipmentAgeChart items={items} loading={loading} /></div>
        </details>
        </section>
      </div>

      {/* Barra de la selección: siempre a la vista (en celular, sobre las pestañas) */}
      {elegidos && !showMosaic && (
        <div data-barra-seleccion className="print:hidden sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] bajo:bottom-14 lg:bottom-4 z-20 flex justify-center px-4 pb-2 animate-reveal">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-brand-ink text-white rounded-2xl shadow-xl pl-5 pr-2 max-[430px]:pl-2 py-2">
            <p role="status" className="text-sm tabular-nums whitespace-nowrap">{listaElegidos.length} elegido{listaElegidos.length === 1 ? '' : 's'}</p>
            <div className="flex items-center gap-2">
              <button type="button" disabled={listaElegidos.length === 0} onClick={() => openModal('asignar')}
                className="px-3 py-2 min-h-11 raton:min-h-0 text-xs font-medium text-white whitespace-nowrap rounded-xl vidrio-oscuro transition disabled:opacity-60 disabled:cursor-not-allowed">Asignar a puesto</button>
              <Button size="sm" disabled={listaElegidos.length === 0} onClick={() => openModal('estado')} className="whitespace-nowrap">Cambiar estado</Button>
              <button type="button" onClick={() => setElegidos(null)} aria-label="Cancelar selección" title="Cancelar selección"
                className="w-11 h-11 raton:w-8 raton:h-8 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"><X size={16} aria-hidden="true" /></button>
            </div>
          </div>
        </div>
      )}

      <ItemFormModal isOpen={modal.type === 'add' || modal.type === 'edit'} onClose={volverAFicha} onSave={handleSave} currentItem={modal.type === 'edit' ? modal.data : null} items={items}
        puestos={isAdmin ? puestos : []}
        encargados={encargados} onAddEncargado={addEncargado}
        puesto={modal.type === 'edit' ? puestoDe(liveModalData) : null} onAbrirPuesto={abrirPuesto} onTrasladar={(item) => openModal('trasladar', item)} />
      <PreviewModal isOpen={modal.type === 'preview'} onClose={closeModal} item={liveModalData} isAdmin={isAdmin} db={db}
        enfocar={modal.desde ?? null} onEdit={() => openModal('edit', liveModalData)}
        onDeactivate={() => openModal('deactivate', modal.data)}
        onDelete={() => openModal('delete', modal.data)}
        onAddNote={addNote}
        puesto={puestoDe(liveModalData)} onAbrirPuesto={abrirPuesto} onTrasladar={(item) => openModal('trasladar', item)}
        onRegistrarEvento={handleEvento} onAnular={handleAnular}
      />
      <TrasladarModal isOpen={modal.type === 'trasladar'} onClose={volverAFicha} equipo={modal.type === 'trasladar' ? liveModalData : null}
        origen={modal.type === 'trasladar' ? puestoDe(liveModalData) : null} puestos={puestos} items={items} onConfirm={handleTrasladar} />
      <DeactivateModal isOpen={modal.type === 'deactivate'} onClose={volverAFicha} onDeactivate={handleDeactivate}
        item={modal.type === 'deactivate' ? liveModalData : null} puesto={modal.type === 'deactivate' ? puestoDe(liveModalData) : null} tickets={ticketsDelEquipo} />
      <CambiarEstadoModal isOpen={modal.type === 'estado'} onClose={closeModal} lista={listaElegidos} tickets={ticketsAbiertos} onConfirm={handleCambiarEstado} />
      <AsignarVariosModal isOpen={modal.type === 'asignar'} onClose={closeModal} lista={listaElegidos} puestos={puestos} onConfirm={handleAsignarVarios} />
      <DeleteConfirmModal isOpen={modal.type === 'delete'} onClose={volverAFicha} onConfirm={handleDelete} itemName={modal.data?.nombre}
        puesto={puestoDe(liveModalData)} tickets={ticketsDelEquipo} />
      {isAdmin && (<>
        <ImportModal isOpen={showImport} onClose={() => setShowImport(false)} items={items} onImport={handleImportar} />
        <ReportModal isOpen={showReport} onClose={() => setShowReport(false)} db={db} items={items} puestos={[...puestos, ...archivados, ...eliminados]} />
        <CargadoresModal isOpen={showCargadores} onClose={() => setShowCargadores(false)} items={items}
          onConfirm={async (lista) => { const n = await completarCargadores(lista); showToast(`${n} cargador${n === 1 ? '' : 'es'} guardado${n === 1 ? '' : 's'} en su casilla`); }} />
        <CompletarHojasModal isOpen={showHojas} onClose={() => setShowHojas(false)} onBuscar={() => buscarFaltantes(items)}
          onConfirm={async (lista) => {
            const deshacer = await completarHojas(lista);
            setShowHojas(false);
            const n = lista.length;
            avisarConDeshacer(n === 1 ? 'El registro ya está en la hoja de su puesto' : `${n} registros ya están en las hojas de sus puestos`, deshacer, 'Las hojas quedaron como estaban');
          }} />
      </>)}
    </main>
  );
};

export default InventoryDashboard;