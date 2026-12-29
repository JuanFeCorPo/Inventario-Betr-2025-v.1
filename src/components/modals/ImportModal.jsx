// Importar desde Excel: se elige el archivo y, antes de guardar, se ve qué va a pasar con cada fila.
// Los equipos que ya existen no se duplican: se dejan igual o, si se pide, se actualizan.
import { useMemo, useRef, useState } from 'react';
import { Modal, Button, BotonCancelar, FormError, FormActions, Spinner } from '../ui';
import { COLUMNS, parseInventoryExcel } from '../../utils/excel';
import { clasificarFilas } from '../../utils/importar';
import useAsyncAction from '../../hooks/useAsyncAction';
import { Upload, AlertTriangle, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';

const s = (n) => (n === 1 ? '' : 's');
const ORDEN = { nuevo: 0, cambia: 1, error: 2 };

const Resumen = ({ icon: Icon, cls, children }) => (
  <li className={`flex items-start gap-1.5 text-sm ${cls}`}><Icon size={15} className="mt-0.5 flex-shrink-0" aria-hidden="true" /><span>{children}</span></li>
);

const Fila = ({ fila, elegida, onElegir }) => {
  const { tipo, existente } = fila;
  const nombre = fila.nombre || existente?.nombre || 'Sin nombre';
  return (
    <li className={tipo === 'error' ? 'bg-rose-50/60' : elegida ? 'bg-brand-orange/5' : ''}>
      <label className={`flex items-start gap-3 px-3.5 py-3 ${tipo === 'error' ? '' : 'cursor-pointer hover:bg-brand-bg/60'}`}>
        {tipo === 'error'
          ? <XCircle size={16} className="mt-0.5 text-rose-700 flex-shrink-0" aria-hidden="true" />
          : <input type="checkbox" checked={elegida} onChange={onElegir} className="mt-0.5 w-4 h-4 rounded border-brand-border flex-shrink-0" />}
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold text-brand-ink break-words min-w-0">{nombre}</span>
            <span className="font-mono text-xs text-brand-slate [overflow-wrap:anywhere]">{fila.numeroInventario || existente?.numeroInventario || 'Sin Nº'}</span>
          </span>
          {tipo === 'nuevo' && <span className="block text-xs text-brand-slate">Nuevo · {fila.categoria} · {fila.estado} · ingreso {fila.fechaIngreso}</span>}
          {tipo === 'cambia' && fila.legibles.map(c => (
            <span key={c.campo} className="block text-xs text-brand-slate [overflow-wrap:anywhere]">{c.campo}: <span className="line-through">{c.de || 'vacío'}</span> → <b className="font-semibold text-brand-ink">{c.a}</b></span>
          ))}
          {fila.errors.map(e => <span key={e} className="block text-xs text-rose-700">{e}</span>)}
          {fila.warnings.map(w => <span key={w} className="flex items-start gap-1 text-xs text-amber-800"><AlertTriangle size={11} className="mt-0.5 flex-shrink-0" aria-hidden="true" />{w}</span>)}
        </span>
        <span className="text-xs text-brand-gray whitespace-nowrap">Fila {fila._row}</span>
      </label>
    </li>
  );
};

const ImportModal = ({ isOpen, onClose, items, onImport }) => {
  const [leidas, setLeidas] = useState(null); // filas del archivo, o null
  const [elegidas, setElegidas] = useState(new Set());
  const [fileError, setFileError] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const [faltan, setFaltan] = useState([]); // columnas obligatorias que el archivo no trae
  const hecho = useRef(null); // lo guardado con este archivo, sumando los reintentos: Deshacer lo quita todo
  const { busy, error, run, reset } = useAsyncAction();

  // Se compara siempre con el inventario de ahora: si un intento guardó una parte, esas filas ya salen como iguales
  const filas = useMemo(() => (leidas ? clasificarFilas(leidas, items) : []), [leidas, items]);
  const de = (tipo) => filas.filter(f => f.tipo === tipo);
  const cambian = de('cambia');
  const iguales = de('igual').length;
  const errores = de('error').length;
  const nuevos = de('nuevo');
  const porCrear = nuevos.filter(f => elegidas.has(f._row));
  const porActualizar = cambian.filter(f => elegidas.has(f._row));
  const total = porCrear.length + porActualizar.length;
  const visibles = filas.filter(f => f.tipo !== 'igual').sort((a, b) => ORDEN[a.tipo] - ORDEN[b.tipo] || a._row - b._row);

  const limpiar = () => { setLeidas(null); setFaltan([]); setElegidas(new Set()); setFileError(''); reset(); };
  const cerrar = () => { limpiar(); onClose(); };

  const handleFile = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setFileError('');
    setLeyendo(true);
    try {
      const { filas: parsed, faltan: sinColumna } = await parseInventoryExcel(file);
      hecho.current = { creados: [], actualizados: [] };
      setFaltan(sinColumna);
      setElegidas(new Set(clasificarFilas(parsed, items).filter(f => f.tipo === 'nuevo').map(f => f._row)));
      setLeidas(parsed);
    } catch (err) {
      setFileError(err.message);
    } finally {
      input.value = '';
      setLeyendo(false);
    }
  };

  const marcar = (lista, si) => setElegidas(prev => {
    const next = new Set(prev);
    lista.forEach(f => (si ? next.add(f._row) : next.delete(f._row)));
    return next;
  });
  const todosCambian = cambian.length > 0 && porActualizar.length === cambian.length;

  const handleConfirm = async () => {
    const datos = {
      nuevos: porCrear.map(({ errors, warnings, _row, _dados, cambios, existente, tipo, legibles, ...fila }) => fila),
      actualizar: porActualizar.map(({ existente, cambios }) => ({ existente, cambios })),
    };
    if (await run(() => onImport(datos, hecho.current), 'No se pudo importar todo. Revisa tu conexión e inténtalo de nuevo: lo que ya se guardó no se repite.')) limpiar();
  };

  const textoBoton = [porCrear.length && `Crear ${porCrear.length}`, porActualizar.length && `${porCrear.length ? 'actualizar' : 'Actualizar'} ${porActualizar.length}`].filter(Boolean).join(' y ') || 'Importar';

  return (
    <Modal isOpen={isOpen} onClose={cerrar} ocupado={busy && !error} enCola={busy && !!error} sucio={!!leidas && total > 0} title="Importar inventario desde Excel" size="lg">
      {!leidas ? (
        <div className="space-y-4">
          <p className="text-brand-slate text-sm">
            Sube un archivo Excel con tu inventario. Para tener las columnas correctas, descárgalo primero con <span className="font-medium text-brand-ink">Exportar</span> y edítalo.
            Antes de guardar verás qué se crea y qué cambia.
          </p>
          <p className="text-brand-slate text-sm">
            <b className="font-semibold text-brand-ink">Columnas de la primera fila:</b> Nombre, N° Inventario y Fecha de Ingreso, obligatorias para crear. Las demás son opcionales: {COLUMNS.filter(c => !['nombre', 'numeroInventario', 'fechaIngreso'].includes(c.key)).map(c => c.label).join(', ')}.
          </p>
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-brand-border rounded-xl py-10 px-4 text-center cursor-pointer hover:border-brand-orange/50 hover:bg-brand-bg/50 focus-within:ring-2 focus-within:ring-[#B86E00] transition">
            {leyendo ? <Spinner /> : <Upload size={28} className="text-brand-gray" aria-hidden="true" />}
            <span className="text-sm text-brand-slate">{leyendo ? 'Leyendo el archivo…' : 'Elegir un archivo .xlsx'}</span>
            <input type="file" accept=".xlsx,.xls" className="sr-only" disabled={leyendo} onChange={handleFile} />
          </label>
          <FormError>{fileError}</FormError>
          <FormActions><BotonCancelar /></FormActions>
        </div>
      ) : (
        <div className="space-y-4">
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
            <Resumen icon={CheckCircle2} cls="text-emerald-700">{nuevos.length} nuevo{s(nuevos.length)} para crear</Resumen>
            {cambian.length > 0 && <Resumen icon={RefreshCw} cls="text-brand-ink">{cambian.length} ya existe{cambian.length === 1 ? '' : 'n'} y trae{cambian.length === 1 ? '' : 'n'} datos distintos</Resumen>}
            {iguales > 0 && <Resumen icon={CheckCircle2} cls="text-brand-slate">{iguales} ya existe{iguales === 1 ? '' : 'n'} y {iguales === 1 ? 'está igual' : 'están iguales'}: no se {iguales === 1 ? 'toca' : 'tocan'}</Resumen>}
            {errores > 0 && <Resumen icon={XCircle} cls="text-rose-700">{errores} no se puede{errores === 1 ? '' : 'n'} importar</Resumen>}
          </ul>

          {faltan.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-3">
              <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
              <span>El archivo no trae {faltan.length === 1 ? 'la columna' : 'las columnas'} {faltan.join(' ni ')}. Así puede actualizar equipos que ya existen, pero no crear nuevos.</span>
            </p>
          )}

          {cambian.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-brand-bg px-3.5 py-3">
              <p className="min-w-0 flex-1 basis-60 text-sm text-brand-slate">Los que ya existen no se tocan, salvo que los marques. Una celda vacía no borra nada.</p>
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => marcar(cambian, !todosCambian)}>
                {todosCambian ? 'Dejar como están' : cambian.length === 1 ? 'Actualizar el que ya existe' : `Actualizar los ${cambian.length} que ya existen`}
              </Button>
            </div>
          )}

          {visibles.length > 0 && (
            <ul aria-label="Filas del archivo" className="max-h-[45vh] overflow-y-auto border border-brand-border rounded-xl divide-y divide-brand-border">
              {visibles.map(f => <Fila key={f._row} fila={f} elegida={elegidas.has(f._row)} onElegir={() => marcar([f], !elegidas.has(f._row))} />)}
            </ul>
          )}

          <FormActions error={error}>
            <Button variant="secondary" type="button" disabled={busy} onClick={limpiar}>Elegir otro archivo</Button>
            <Button variant="primary" type="button" disabled={busy || total === 0} onClick={handleConfirm} className="flex items-center gap-2">
              {busy && <Spinner size="sm" tone="dark" />}{busy ? 'Importando…' : textoBoton}
            </Button>
          </FormActions>
        </div>
      )}
    </Modal>
  );
};

export default ImportModal;
