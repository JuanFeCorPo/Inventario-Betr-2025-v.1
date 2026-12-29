// ─────────────────────────────────────────────
//  Cronograma del año con el aspecto del formato F-MAN-01: P (programado, MC azul)
//  y E (ejecutado, verde). Lo ejecutado llega solo de los puestos y los equipos.
//  T.I.: tocar el nombre o un mes del renglón E registra el mantenimiento;
//  con "Programar" activo, tocar un mes del renglón P lo pone o lo quita. Con teclado:
//  una sola parada de Tab, flechas para moverse, Enter o espacio para marcar, Escape para salir.
// ─────────────────────────────────────────────

import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarCog, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Search, X } from 'lucide-react';
import { Button, Spinner } from '../ui';
import useCronograma from '../../hooks/useCronograma';
import { useEscape } from '../../hooks/usePopover';
import { countOverdueMaintenance } from '../../utils/maintenance';
import { MESES, PRIMER_ANIO, alternarMes, buscarFilas, fechaSugerida, leFalta, mesFuturo, resumenCronograma } from '../../utils/cronograma';
import { descargarCronogramaExcel, imprimirCronograma } from '../../utils/cronogramaExport';

const TD = 'border-b border-r border-brand-border text-center';
const MC = 'bg-[#1155CC] text-white font-semibold';
// P y E quedan fijas junto al nombre al correr la tabla hacia el lado
const PE = 'sticky left-36 md:left-48 2xl:left-60 z-10 bg-white text-brand-slate';
const EJ = 'bg-[#00FF00] text-black font-semibold';

// `mesFoco`: mes de esta fila que recibe el Tab al programar (0 = ninguno)
const Fila = memo(({ f, fila, mesFoco, anio, isAdmin, programando, onRegistrar, onPlan }) => {
  const registrable = isAdmin && f.item.estado !== 'De Baja';
  const altoP = programando ? 'h-11 raton:h-7' : 'h-7'; // al programar con el dedo, casillas de 44 px
  const altoE = registrable && !programando ? 'h-11 raton:h-7' : 'h-7'; // tocar un mes de E registra
  const fuera = f.rango >= 4 ? 'bg-[#F4CCCC]' : 'bg-white';
  return (
    <tbody>
      <tr className={altoP}>
        <td rowSpan={2} className={`${TD} text-brand-slate tabular-nums`}>{f.n}</td>
        <td rowSpan={2} className={`${TD} hidden md:table-cell font-mono whitespace-nowrap px-2 ${fuera}`}>{f.codigo}</td>
        <th scope="rowgroup" rowSpan={2} className={`${TD} sticky left-0 z-10 font-medium text-brand-ink ${fuera}`}>
          {registrable ? (
            <button type="button" onClick={() => onRegistrar(f)} title="Registrar mantenimiento"
              className="w-full min-h-14 px-2 py-1 hover:underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#B86E00]">
              {f.nombre}<span className="md:hidden block font-mono font-normal text-[11px] text-brand-slate">{f.codigo}</span>
              <span className="sr-only">, registrar mantenimiento</span>
            </button>
          ) : <span className="block px-2 py-1">{f.nombre}<span className="md:hidden block font-mono font-normal text-[11px] text-brand-slate">{f.codigo}</span></span>}
        </th>
        <td className={`${TD} ${PE}`}><abbr title="Programado" className="no-underline">P</abbr></td>
        {MESES.map((m, i) => {
          const si = f.plan.includes(i + 1);
          return (
            <td key={m} className={`${TD} p-0 ${altoP} ${si ? MC : programando ? 'bg-sky-50' : ''}`}>
              {programando ? (
                <button type="button" data-celda={`${fila}-${i + 1}`} tabIndex={mesFoco === i + 1 ? 0 : -1} aria-pressed={si} aria-label={`${f.nombre}: programar en ${m}`} onClick={() => onPlan(f, i + 1)}
                  className={`scroll-mt-12 scroll-ml-48 md:scroll-ml-60 block w-full ${altoP} hover:bg-[#1155CC]/20 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#B86E00]`}>{si ? 'MC' : ''}</button>
              ) : si ? 'MC' : null}
            </td>
          );
        })}
        <td rowSpan={2} className="border-b border-brand-border px-3 py-1 text-left text-brand-slate">
          {f.observaciones.map(o => <p key={o.mes}><span className="font-semibold text-brand-ink">{MESES[o.mes - 1]}:</span> {o.texto}</p>)}
        </td>
      </tr>
      <tr className={altoE}>
        <td className={`${TD} ${PE}`}><abbr title="Ejecutado" className="no-underline">E</abbr></td>
        {MESES.map((m, i) => {
          const si = f.hechos.has(i + 1);
          const tocable = registrable && !programando && !si && !mesFuturo(anio, i + 1);
          return (
            <td key={m} className={`${TD} p-0 ${altoE} ${si ? EJ : ''}`}>
              {/* Atajo del mouse: con teclado se registra desde el nombre (una parada por fila, no doce) */}
              {si ? 'E' : tocable ? <button type="button" tabIndex={-1} aria-hidden="true" title={`Registrar en ${m.toLowerCase()}`} onClick={() => onRegistrar(f, i + 1)} className={`block w-full ${altoE} hover:bg-[#00FF00]/30`} /> : null}
            </td>
          );
        })}
      </tr>
    </tbody>
  );
});
Fila.displayName = 'Fila';

const CronogramaView = ({ db, isAdmin, items, puestos, archivados, onRegister, showToast }) => {
  const actual = new Date().getFullYear();
  const [anio, setAnio] = useState(actual);
  const [term, setTerm] = useState('');
  const [soloFaltan, setSoloFaltan] = useState(false);
  const [programando, setProgramando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const tablaRef = useRef(null);
  const todos = useMemo(() => [...puestos, ...archivados], [puestos, archivados]);
  const { filas, loading, incompleto, guardarPlan } = useCronograma(db, { items, puestos: todos, anio });
  const resumen = useMemo(() => resumenCronograma(filas), [filas]);
  const visibles = useMemo(() => buscarFilas(soloFaltan ? filas.filter(leFalta) : filas, term), [filas, soloFaltan, term]);

  const registrar = useCallback((f, mes) => onRegister({
    item: f.item, ubic: { puesto: f.puesto, titulo: f.nombre }, fechaInicial: mes ? fechaSugerida(anio, mes) : null,
  }), [onRegister, anio]);
  // Programar con teclado: las flechas recorren la cuadrícula de meses
  const [celda, setCelda] = useState([0, new Date().getMonth() + 1]);
  const programarRef = useRef(null);
  const filaFoco = Math.min(celda[0], Math.max(visibles.length - 1, 0));
  const moverCelda = (e) => {
    const paso = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    const aqui = e.target.dataset?.celda?.split('-').map(Number);
    if (!programando || !paso || !aqui) return;
    e.preventDefault();
    const nueva = [aqui[0] + paso[0], aqui[1] + paso[1]];
    const boton = tablaRef.current.querySelector(`[data-celda="${nueva.join('-')}"]`);
    if (boton) { setCelda(nueva); boton.focus(); }
  };
  useEscape(programando, () => { setProgramando(false); programarRef.current?.focus(); });

  // Siempre la versión vigente, sin volver a pintar todas las filas por cada cambio
  const planRef = useRef(null);
  planRef.current = (f, mes) => guardarPlan(f.item, alternarMes(f.plan, mes)).catch(() => showToast('No se pudo guardar. Revisa tu conexión.'));
  const cambiarPlan = useCallback((f, mes) => planRef.current(f, mes), []);

  const excel = async () => {
    setGenerando(true);
    try { await descargarCronogramaExcel(filas, anio); }
    catch (e) { console.error(e); showToast('No se pudo generar el Excel. Intenta de nuevo.'); }
    finally { setGenerando(false); }
  };
  const pdf = () => { if (!imprimirCronograma(filas, anio)) showToast('El navegador bloqueó la ventana: permite las ventanas emergentes para este sitio.'); };

  const vencidos = useMemo(() => countOverdueMaintenance(items), [items]);
  const buscarRef = useRef(null);

  // Si la tabla no cabe a lo ancho, se abre con el mes en curso y los anteriores a la vista
  useLayoutEffect(() => {
    const caja = tablaRef.current;
    if (!caja || loading || anio !== actual || caja.scrollWidth <= caja.clientWidth) return;
    const mes = caja.querySelector('[data-mes-actual]');
    if (mes) caja.scrollLeft = mes.offsetLeft + mes.offsetWidth - caja.clientWidth;
  }, [loading, anio, actual]);

  const bloqueado = loading || incompleto; // no descargar un documento al que le falten datos
  const boton = 'flex items-center gap-1.5';
  const flecha = 'w-11 h-11 raton:w-9 raton:h-9 flex items-center justify-center rounded-lg vidrio text-brand-slate hover:text-brand-ink disabled:opacity-40';
  return (
    <section aria-label={`Cronograma ${anio}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center sm:gap-1">
          <button type="button" aria-label="Año anterior" disabled={anio <= PRIMER_ANIO} onClick={() => setAnio(a => a - 1)} className={flecha}><ChevronLeft size={16} /></button>
          <p aria-live="polite" className="w-14 text-center text-lg font-bold tabular-nums text-brand-ink">{anio}</p>
          <button type="button" aria-label="Año siguiente" disabled={anio > actual} onClick={() => setAnio(a => a + 1)} className={flecha}><ChevronRight size={16} /></button>
        </div>
        <div className="relative order-1 sm:order-none flex-1 basis-full sm:basis-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
          <input ref={buscarRef} value={term} onChange={e => setTerm(e.target.value)} placeholder="Buscar puesto, persona o Nº" aria-label="Buscar en el cronograma"
            className={`w-full bg-white border border-brand-border text-brand-ink placeholder-brand-gray pl-9 ${term ? 'pr-11' : 'pr-2'} h-11 raton:h-9 rounded-xl text-base raton:text-sm focus:outline-none focus:ring-2 focus:ring-[#B86E00]`} />
          {term && <button type="button" onClick={() => { setTerm(''); buscarRef.current?.focus(); }} aria-label="Limpiar búsqueda" className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-9 flex items-center justify-center text-brand-gray hover:text-brand-ink"><X size={14} /></button>}
        </div>
        <Button size="sm" variant="secondary" aria-pressed={soloFaltan} onClick={() => setSoloFaltan(v => !v)} className={`order-2 sm:order-none flex-1 sm:flex-none ${soloFaltan ? '!bg-brand-ink !text-white' : ''}`}><span>{anio > actual ? 'Por hacer' : 'Sin ejecutar'} · </span>{loading ? '…' : resumen.faltan}</Button>
        {isAdmin && <Button ref={programarRef} size="sm" variant="secondary" aria-pressed={programando} onClick={() => setProgramando(v => !v)} className={`order-2 sm:order-none flex-1 sm:flex-none justify-center ${boton} ${programando ? '!bg-brand-ink !text-white' : ''}`}><CalendarCog size={14} aria-hidden="true" /> {programando ? 'Listo' : 'Programar'}</Button>}
        {/* En celular, junto al año: así los controles ocupan tres filas y no cinco */}
        <div className="ml-auto sm:ml-0 flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={bloqueado || generando} onClick={excel} className={boton}>{generando ? <Spinner size="sm" /> : <FileSpreadsheet size={14} className="hidden min-[360px]:block" aria-hidden="true" />} Excel</Button>
        <Button size="sm" variant="secondary" disabled={bloqueado} onClick={pdf} className={boton}><FileText size={14} className="hidden min-[360px]:block" aria-hidden="true" /> PDF</Button>
        </div>
      </div>

      {incompleto && <p role="alert" className="mb-3 text-sm text-rose-700">No se pudo leer todo el historial. Recarga la página antes de descargar.</p>}
      <p className="mb-2 text-xs text-brand-slate" role="status">
        {loading ? 'Leyendo los mantenimientos registrados…'
          : programando ? 'Toca un mes del renglón P para programarlo o quitarlo. Se guarda al instante. Con teclado: flechas y espacio; Escape termina.'
            : `${resumen.programados} programados · ${resumen.ejecutados} ejecutados${anio === actual && vencidos ? ` · ${vencidos} vencido${vencidos === 1 ? '' : 's'} (terminó el mes sin hacerse)` : ''}${isAdmin ? '. Toca un nombre, o un mes del renglón E, para registrar.' : ''}`}
      </p>

      {/* En pantallas grandes la tabla usa todo el ancho de la ventana (lo demás sigue alineado con el menú) */}
      <div className="2xl:mx-[calc(50%-50vw+2rem)] bg-white border border-brand-border rounded-2xl shadow-card overflow-auto max-h-[78vh] relative" ref={tablaRef} onKeyDown={moverCelda} tabIndex={0} role="region" aria-label="Tabla del cronograma">
        <table className="w-full min-w-[980px] md:min-w-[1240px] text-xs border-separate border-spacing-0">
          <caption className="sr-only">Cronograma de mantenimiento de equipos e infraestructura {anio}, F-MAN-01</caption>
          <thead className="sticky top-0 z-20 bg-white">
            <tr className="h-10">
              <th scope="col" className={`${TD} w-10 font-semibold`}>Item</th>
              <th scope="col" className={`${TD} hidden md:table-cell w-28 2xl:w-32 font-semibold`}>Código</th>
              <th scope="col" className={`${TD} sticky left-0 z-10 bg-white w-36 md:w-48 2xl:w-60 font-semibold`}>Nombre del equipo</th>
              <td className={`${TD} ${PE} w-6 min-w-6`} />
              {MESES.map((m, i) => <th key={m} scope="col" data-mes-actual={i === new Date().getMonth() ? '' : undefined} className={`${TD} w-11 md:w-14 2xl:w-20 font-medium`}><abbr title={m} className="no-underline">{m.slice(0, 3)}</abbr></th>)}
              <th scope="col" className="border-b border-brand-border font-semibold px-3 text-left">Observaciones</th>
            </tr>
          </thead>
          {!loading && visibles.map((f, i) => <Fila key={f.item.id} f={f} fila={i} mesFoco={programando && i === filaFoco ? celda[1] : 0} anio={anio} isAdmin={isAdmin} programando={programando} onRegistrar={registrar} onPlan={cambiarPlan} />)}
        </table>
        {loading ? <div className="flex justify-center py-16"><Spinner /></div>
          : visibles.length === 0 && <p className="py-12 text-center text-sm text-brand-gray">{filas.length ? 'Ningún equipo coincide.' : 'No hay equipos en este año.'}</p>}
      </div>
      <ul className="flex gap-4 mt-3 text-xs text-brand-slate">
        <li className="flex items-center gap-1.5"><span className={`${MC} px-1.5 rounded-sm`}>MC</span> Mantenimiento de cómputo programado</li>
        <li className="flex items-center gap-1.5"><span className={`${EJ} px-1.5 rounded-sm`}>E</span> Ejecutado</li>
      </ul>
    </section>
  );
};

export default CronogramaView;
