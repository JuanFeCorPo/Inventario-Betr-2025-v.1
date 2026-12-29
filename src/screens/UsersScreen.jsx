import { useState, useEffect, useMemo, useRef } from 'react';
import {
  collection, doc, updateDoc, setDoc, query, Timestamp, arrayUnion
} from 'firebase/firestore';
import {
  Users, ArrowLeft, Shield, BookOpen, PackagePlus,
  Loader2, UserCheck, Search, ChevronDown,
  UserX, UserPlus, X, History, AlertTriangle, User
} from 'lucide-react';
import { Button, BotonCancelar, Modal, EmptyState, Field, FormActions, Spinner } from '../components/ui';
import { fieldClass } from '../components/ui/fieldClasses';
import { HistoryModal } from '../components/modals/OtherModals';
import useAsyncAction from '../hooks/useAsyncAction';
import { useTicketsPendientes, reasignarTickets } from '../hooks/useTickets';
import { esMio, personasQueAtienden } from '../utils/tickets';
import { escuchar } from '../hooks/useConexion';
import useToast from '../hooks/useToast';
import { ROLES, sortUsers, filtroUsuario } from '../utils/roles';
import { coincide } from '../utils/buscar';
import { teclasRadio, tabRadio } from '../hooks/usePopover';

// Qué puede hacer cada rol (a la vista en "¿Qué puede hacer cada rol?").
const ROLE_HELP = {
  Administrador: 'Todo: edita y da de baja equipos, atiende tickets y maneja usuarios',
  Auxiliar:      'Ve todo y añade equipos; no edita ni da de baja',
  Lector:        'Solo mira: inventario, puestos, tickets y mantenimientos',
  Colaborador:   'Solo su puesto y sus tickets; no ve el inventario',
};

const ROLE_STYLE = {
  Administrador: { cls: 'bg-brand-orange/10 text-brand-ember border-brand-orange/20', Icon: Shield },
  Auxiliar:      { cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',            Icon: PackagePlus },
  Lector:        { cls: 'bg-brand-slate/10 text-brand-slate border-brand-slate/20',   Icon: BookOpen },
  Colaborador:   { cls: 'bg-brand-bg text-brand-gray border-brand-border',             Icon: User },
};

// Filtros de la lista (ver filtroUsuario en utils/roles.js)
const FILTROS = [['todos', 'Todos'], ['Administrador', 'Admin.'], ['Auxiliar', 'Auxiliares'], ['Lector', 'Lectores'], ['Colaborador', 'Colaboradores'], ['inactivos', 'Sin acceso']];

const RoleBadge = ({ role }) => {
  const { cls, Icon } = ROLE_STYLE[role] ?? ROLE_STYLE.Lector;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      <Icon size={10} />
      {role}
    </span>
  );
};

// Selector de rol compacto, en la fila del usuario.
const RoleSelect = ({ user, disabled, onChange }) => (
  <select value={user.role ?? 'Lector'} disabled={disabled}
    onChange={e => onChange(user, e.target.value)}
    aria-label={`Rol de ${user.email}`}
    title={disabled ? 'Es el único administrador activo' : ROLE_HELP[user.role ?? 'Lector']}
    className="w-full bg-white border border-brand-border text-brand-ink text-base raton:text-sm font-medium pl-2.5 pr-2 h-11 raton:h-9 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#B86E00] transition disabled:opacity-50 disabled:cursor-not-allowed">
    {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
  </select>
);

// Si la persona atiende tickets, se elige quién sigue con ellos antes de quitarle el acceso o el rol.
// `suyos`: sus tickets en proceso. `personas`: quiénes pueden tomarlos (ver personasQueAtienden).
const PasarTickets = ({ suyos, personas, elegida, onElegir }) => (
  <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200">
    <Field label={`Tiene ${suyos.length} ticket${suyos.length === 1 ? '' : 's'} en proceso. ¿Quién sigue con ${suyos.length === 1 ? 'él' : 'ellos'}?`}
      hint={elegida ? 'La persona que reportó verá el cambio en su ticket.' : 'Quedan sin quien los atienda y salen como pendientes para todo T.I.'}>
      <select value={elegida} onChange={e => onElegir(e.target.value)} className={fieldClass}>
        {personas.map(p => <option key={p.uid} value={p.uid}>{p.etiqueta}</option>)}
        <option value="">Nadie por ahora</option>
      </select>
    </Field>
  </div>
);
// Arranca en quien está haciendo el cambio, si atiende tickets
const useQuienSigue = (abierto, personas, yo) => {
  const [elegida, setElegida] = useState('');
  useEffect(() => {
    if (abierto) setElegida(personas.some(p => p.uid === yo) ? yo : '');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, [abierto]);
  return [elegida, setElegida, personas.find(p => p.uid === elegida) ?? null];
};

// Todo cambio de rol se confirma: con las flechas del teclado, la lista cambia sola.
// `cambio`: { user, rol } o null.
const ConfirmarRolModal = ({ cambio, yo, onClose, onConfirm }) => {
  const ultimo = useRef(cambio);
  if (cambio) ultimo.current = cambio;
  const { user: u, rol, suyos = [], personas = [] } = ultimo.current ?? {};
  const [elegida, setElegida, persona] = useQuienSigue(!!cambio, personas, yo);
  return (
    <Modal isOpen={!!cambio} onClose={onClose} title="Cambiar rol" size="sm">
      <p className="text-sm text-brand-ink break-words">
        ¿Cambiar a <b className="font-semibold">{u?.nombre || u?.email}</b> de {u?.role ?? 'Lector'} a <b className="font-semibold">{rol}</b>?
      </p>
      <p className="text-sm text-brand-slate mt-2">
        {rol === 'Administrador'
          ? 'Podrá editar y eliminar equipos, atender tickets y cambiar el rol o el acceso de cualquier persona, incluido el tuyo.'
          : `${ROLE_HELP[rol] ?? ''}.`}
      </p>
      {suyos.length > 0 && <PasarTickets suyos={suyos} personas={personas} elegida={elegida} onElegir={setElegida} />}
      <FormActions>
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button type="button" onClick={() => onConfirm(suyos.length ? persona : null)}>Cambiar a {rol}</Button>
      </FormActions>
    </Modal>
  );
};

// Quitar el acceso saca a la persona de la app en ese momento: se confirma. `salida`: { user, suyos, personas } o null.
const ConfirmarSalidaModal = ({ salida, yo, onClose, onConfirm }) => {
  const ultimo = useRef(salida);
  if (salida) ultimo.current = salida;
  const { user: u, suyos = [], personas = [] } = ultimo.current ?? {};
  const [elegida, setElegida, persona] = useQuienSigue(!!salida, personas, yo);
  return (
    <Modal isOpen={!!salida} onClose={onClose} title="Quitar el acceso" size="sm">
      <p className="text-sm text-brand-ink break-words">¿Quitarle el acceso a <b className="font-semibold">{u?.nombre || u?.email}</b>?</p>
      <p className="text-sm text-brand-slate mt-2">Si tiene la app abierta, sale de inmediato. Su historial se conserva.</p>
      {suyos.length > 0 && <PasarTickets suyos={suyos} personas={personas} elegida={elegida} onElegir={setElegida} />}
      <FormActions>
        <Button variant="secondary" type="button" onClick={onClose}>Cancelar</Button>
        <Button variant="danger" type="button" onClick={() => onConfirm(suyos.length ? persona : null)}>Quitar acceso</Button>
      </FormActions>
    </Modal>
  );
};

// Modal para registrar un usuario ya existente en Firebase Auth
const AddUserModal = ({ isOpen, onClose, onAdd }) => {
  const [uid,    setUid]    = useState('');
  const [email,  setEmail]  = useState('');
  const [role,   setRole]   = useState('Lector');
  const [errors, setErrors] = useState({});
  const { busy, error, run, reset } = useAsyncAction();

  useEffect(() => {
    if (isOpen) { setUid(''); setEmail(''); setRole('Lector'); setErrors({}); reset(); }
  }, [isOpen, reset]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const next = {};
    if (!uid.trim()) next.uid = 'Pega el UID del usuario.';
    if (!email.trim()) next.email = 'Escribe el correo del usuario.';
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Revisa el correo: falta el @ o el dominio.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    run(() => onAdd({ uid: uid.trim(), email: email.trim(), role }),
      'No se pudo registrar. Verifica que el UID sea correcto y que tengas permisos de Administrador.');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} ocupado={busy && !error} enCola={busy && !!error} sucio={!!(uid.trim() || email.trim())} title="Registrar cuenta con contraseña" size="sm">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-brand-slate">
          Solo para quien no usa Google de Betrmedia. Si la persona tiene correo @betrmedia.com, no la registres aquí: pídele que entre con Google y luego cambia su rol en la lista.
        </p>
        <Field label="Código de la cuenta (UID)" required error={errors.uid}
          hint="Crea la cuenta en Firebase → Authentication → Users y copia su “User UID”.">
          <input value={uid} onChange={e => { setUid(e.target.value); setErrors(p => ({ ...p, uid: '' })); }}
            placeholder="Ej: abc123xyz…" autoFocus autoComplete="off" aria-required="true"
            aria-invalid={!!errors.uid} className={fieldClass} />
        </Field>
        <Field label="Correo" required error={errors.email}>
          <input type="email" value={email} onChange={e => { setEmail(e.target.value); setErrors(p => ({ ...p, email: '' })); }}
            placeholder="usuario@empresa.com" autoComplete="off" aria-required="true"
            aria-invalid={!!errors.email} className={fieldClass} />
        </Field>
        <Field label="Rol">
          <select value={role} onChange={e => setRole(e.target.value)} className={fieldClass}>
            {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <FormActions error={error}>
          <BotonCancelar disabled={busy} />
          <Button variant="primary" type="submit" disabled={busy} className="flex items-center gap-2">
            {busy && <Spinner size="sm" tone="dark" />}
            {busy ? 'Registrando…' : 'Registrar'}
          </Button>
        </FormActions>
      </form>
    </Modal>
  );
};

const UsersScreen = ({ db, currentUser, onBack }) => {
  const [users,      setUsers]      = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [saving,     setSaving]     = useState(null);
  const [pageError,  setPageError]  = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [historyUser, setHistoryUser] = useState(null);
  const [porConfirmar, setPorConfirmar] = useState(null); // { user, rol } del cambio sin confirmar
  const [porSalir, setPorSalir] = useState(null); // { user, suyos, personas } de a quién se le va a quitar el acceso
  const { tickets } = useTicketsPendientes(db);
  const [term, setTerm] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const { show: showToast } = useToast();

  useEffect(() => {
    if (!db) return undefined;
    return escuchar(query(collection(db, 'users')), snap => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
  }, [db]);

  const activeAdminCount = users.filter(u => (u.role ?? 'Lector') === 'Administrador' && (u.active ?? true)).length;

  const updateUser = async (userId, changes, actionLabel) => {
    setSaving(userId);
    setPageError('');
    try {
      const entry = { timestamp: Timestamp.now(), user: currentUser.email, action: actionLabel };
      await updateDoc(doc(db, 'users', userId), { ...changes, history: arrayUnion(entry) });
      return true;
    } catch (e) {
      setPageError('No se pudo actualizar el usuario. Verifica tu conexión o permisos.');
      return false;
    } finally {
      setSaving(null);
    }
  };

  const addUser = async ({ uid, email, role }) => {
    const entry = { timestamp: Timestamp.now(), user: currentUser.email, action: 'Usuario registrado en el sistema.' };
    await setDoc(doc(db, 'users', uid), { email, role, active: true, history: [entry] });
    setShowAddModal(false);
    showToast(`${email} registrado`);
  };

  const isLastActiveAdmin = (user) =>
    user.role === 'Administrador' && (user.active ?? true) && activeAdminCount <= 1;

  const nombreDe = (user) => user.nombre || user.email;
  const deshacer = (user, cambios, accion, devolver = () => {}) => ({
    ms: 10000,
    action: { label: 'Deshacer', onClick: async () => {
      if (!await updateUser(user.id, cambios, accion)) return;
      try { await devolver(); showToast(`Se deshizo el cambio de ${nombreDe(user)}`); }
      catch { showToast('Se deshizo el cambio, pero sus tickets no volvieron. Pásalos desde Tickets.'); }
    } },
  });
  // Lo que lleva alguien que deja de atender, y a quién se le puede pasar
  const loQueLleva = (user) => {
    const quien = { uid: user.id, nombre: user.nombre, email: user.email };
    const suyos = user.role === 'Administrador' ? tickets.filter(t => t.estado === 'en_proceso' && esMio(t, quien)) : [];
    return { suyos, personas: personasQueAtienden(users.filter(u => u.id !== user.id), {}) };
  };
  // Primero pasan los tickets: si falla, la persona sigue como estaba. Devuelve cómo deshacerlo, o false.
  const pasarTickets = async (user, { suyos, persona }) => {
    if (!persona) return () => {};
    setSaving(user.id); setPageError('');
    try { return await reasignarTickets(db, currentUser, suyos, persona); }
    catch (e) { console.error(e); setPageError('No se pudieron pasar los tickets, así que no se cambió nada. Revisa tu conexión e inténtalo de nuevo.'); return false; }
    finally { setSaving(null); }
  };
  const conTickets = (mensaje, { suyos, persona }) => (persona ? `${mensaje}. ${suyos.length === 1 ? 'Su ticket pasó' : `Sus ${suyos.length} tickets pasaron`} a ${persona.uid === currentUser.uid ? 'tu nombre' : persona.nombre}` : mensaje);
  const aplicarRol = async (user, newRole, pase) => {
    const antes = user.role ?? 'Lector';
    const devolver = await pasarTickets(user, pase);
    if (!devolver) return;
    if (await updateUser(user.id, { role: newRole }, `Rol cambiado a "${newRole}".`)) {
      showToast(conTickets(`${nombreDe(user)} ahora es ${newRole}`, pase), deshacer(user, { role: antes }, `Se deshizo el cambio de rol: vuelve a "${antes}".`, devolver));
    }
  };

  const changeRole = (user, newRole) => {
    if (newRole === (user.role ?? 'Lector')) return;
    if (isLastActiveAdmin(user)) {
      setPageError('No puedes quitarle el rol de Administrador: es el único administrador activo.');
      return;
    }
    setPorConfirmar({ user, rol: newRole, ...loQueLleva(user) });
  };

  const toggleActive = async (user, pase = {}) => {
    if (isLastActiveAdmin(user)) {
      setPageError('No puedes desactivar al único administrador activo.');
      return;
    }
    const newActive = !(user.active ?? true);
    const devolver = await pasarTickets(user, pase);
    if (!devolver) return;
    if (await updateUser(user.id, { active: newActive }, newActive ? 'Acceso activado.' : 'Acceso desactivado.')) {
      showToast(newActive ? `${nombreDe(user)} ya puede entrar` : conTickets(`${nombreDe(user)} ya no puede entrar`, pase),
        deshacer(user, { active: !newActive }, newActive ? 'Se deshizo: acceso desactivado.' : 'Se deshizo: acceso activado.', devolver));
    }
  };

  const conteo = (f) => users.filter(u => filtroUsuario(u, f)).length;
  const lista = useMemo(
    () => sortUsers(users.filter(u => filtroUsuario(u, filtro) && coincide(term, [u.nombre, u.email]))),
    [users, filtro, term],
  );

  return (
    <main className="min-h-screen bg-brand-bg font-sans">
      <div className="fixed inset-0 bg-glow pointer-events-none" />

      <AddUserModal isOpen={showAddModal} onClose={() => setShowAddModal(false)} onAdd={addUser} />
      <ConfirmarSalidaModal salida={porSalir} yo={currentUser.uid} onClose={() => setPorSalir(null)} onConfirm={(persona) => { const { user, suyos } = porSalir; setPorSalir(null); toggleActive(user, { suyos, persona }); }} />
      <ConfirmarRolModal cambio={porConfirmar} yo={currentUser.uid} onClose={() => setPorConfirmar(null)} onConfirm={(persona) => { const { user, rol, suyos } = porConfirmar; setPorConfirmar(null); aplicarRol(user, rol, { suyos, persona }); }} />

      <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">

        {/* Header */}
        <header className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-4">
            {onBack && <button onClick={onBack} aria-label="Volver al inventario" title="Volver al inventario"
              className="p-2.5 vidrio rounded-xl transition text-brand-slate hover:text-brand-ink">
              <ArrowLeft size={18} />
            </button>}
            <div>
              <h1 className="text-xl font-bold text-brand-ink">Usuarios</h1>
              <p className="text-xs text-brand-gray mt-0.5">{loading ? 'Cargando…' : `${users.length} personas · ${conteo('inactivos')} sin acceso`}</p>
            </div>
          </div>
          <button onClick={() => setShowAddModal(true)} aria-label="Registrar cuenta con contraseña"
            className="flex items-center gap-2 vidrio text-brand-slate hover:text-brand-ink text-sm font-medium px-4 h-11 raton:h-10 rounded-xl transition flex-shrink-0">
            <UserPlus size={15} />
            <span className="hidden sm:inline">Registrar cuenta con contraseña</span>
          </button>
        </header>

        {/* Error de acción */}
        {pageError && (
          <div role="alert" className="mb-6 bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 animate-reveal">
            <AlertTriangle size={18} className="text-rose-500 flex-shrink-0 mt-0.5" />
            <p className="text-rose-700 text-sm flex-1">{pageError}</p>
            <button onClick={() => setPageError('')} aria-label="Cerrar aviso" className="text-rose-500 hover:text-rose-700 p-0.5">
              <X size={16} />
            </button>
          </div>
        )}

        <details className="group bg-white border border-brand-border rounded-2xl shadow-card mb-4">
          <summary className="flex items-center justify-between gap-2 px-4 min-h-11 py-2.5 cursor-pointer text-sm font-semibold text-brand-ink list-none rounded-2xl hover:bg-brand-bg/50 [&::-webkit-details-marker]:hidden">
            Cómo dar acceso y qué puede hacer cada rol
            <ChevronDown size={16} className="text-brand-gray transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="px-4 pb-4 pt-1 space-y-3 text-sm text-brand-slate">
            <p>
              Con correo de Betrmedia no hay que registrar a nadie: la persona entra con Google, queda como <span className="font-medium text-brand-ink">Colaborador</span> y, si es de T.I., aquí le cambias el rol.
            </p>
            <dl className="grid sm:grid-cols-[130px_1fr] gap-x-4 gap-y-1 sm:gap-y-2">
              {ROLES.map(r => (
                <div key={r} className="contents">
                  <dt className="font-semibold text-brand-ink">{r}</dt>
                  <dd className="mb-1.5 sm:mb-0">{ROLE_HELP[r]}</dd>
                </div>
              ))}
            </dl>
          </div>
        </details>

        {/* Buscar y filtrar */}
        <div className="flex flex-col gap-3 mb-4">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-gray pointer-events-none" aria-hidden="true" />
            <input value={term} onChange={e => setTerm(e.target.value)} placeholder="Nombre o correo" aria-label="Buscar usuarios por nombre o correo"
              className={`w-full bg-white border border-brand-border text-brand-ink placeholder-brand-gray pl-9 ${term ? 'pr-11' : 'pr-2'} h-11 raton:h-10 rounded-xl text-base raton:text-sm focus:outline-none focus:ring-2 focus:ring-[#B86E00] transition shadow-sm`} />
            {term && (
              <button type="button" onClick={() => setTerm('')} aria-label="Limpiar búsqueda"
                className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-brand-gray hover:text-brand-ink">
                <X size={14} />
              </button>
            )}
          </div>
          <div role="radiogroup" aria-label="Mostrar" onKeyDown={teclasRadio} className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:flex sm:flex-wrap sm:justify-between gap-1 p-1 vidrio rounded-xl">
            {FILTROS.map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={filtro === k} tabIndex={tabRadio(filtro === k)} onClick={() => setFiltro(k)}
                className={`h-11 raton:h-8 px-2 sm:px-3 rounded-lg text-[13px] sm:text-sm font-medium transition whitespace-nowrap ${filtro === k ? 'bg-brand-ink text-white' : 'text-brand-slate hover:text-brand-ink'}`}>
                {label} <span className="tabular-nums">{conteo(k)}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Lista */}
        <div className="bg-white border border-brand-border rounded-2xl shadow-card overflow-hidden">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-16 text-brand-gray">
              <Loader2 size={24} className="animate-spin text-brand-ember" />
              <span className="text-sm">Cargando usuarios…</span>
            </div>
          ) : lista.length === 0 ? (
            <EmptyState icon={<Users size={32} />} title={users.length === 0 ? 'No hay usuarios registrados aún.' : 'Nadie coincide con esta búsqueda.'}
              action={users.length > 0 && <Button variant="secondary" size="sm" onClick={() => { setTerm(''); setFiltro('todos'); }}>Ver todos</Button>} />
          ) : (
            <ul className="divide-y divide-brand-border">
              {lista.map(user => {
                const isActive    = user.active ?? true;
                const isSelf      = user.id === currentUser.uid;
                const isSaving    = saving === user.id;
                const isLastAdmin = isLastActiveAdmin(user);
                return (
                  <li key={user.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 sm:px-5 py-3 ${isActive ? '' : 'bg-brand-bg/60'}`}>
                    <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
                      <p className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
                        <span className="min-w-0 [overflow-wrap:anywhere]">{user.nombre || user.email}</span>
                        {isSelf && <span className="text-xs font-medium text-brand-ember flex-shrink-0">Tú</span>}
                        {!isActive && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white border border-brand-border text-brand-slate flex-shrink-0">Sin acceso</span>}
                        {isSaving && <Loader2 size={14} className="animate-spin text-brand-ember flex-shrink-0" aria-label="Guardando" />}
                      </p>
                      {user.nombre && <p className="text-xs text-brand-gray truncate">{user.email}</p>}
                    </div>
                    <div className="order-1 sm:order-none flex-1 sm:flex-none sm:w-44">
                      {isSelf
                        ? <RoleBadge role={user.role ?? 'Lector'} />
                        : <RoleSelect user={user} disabled={isSaving || isLastAdmin} onChange={changeRole} />}
                    </div>
                    <button type="button" onClick={() => setHistoryUser(user)} title="Ver historial" aria-label={`Ver historial de ${user.email}`}
                      className="w-11 h-11 raton:w-9 raton:h-9 flex items-center justify-center rounded-lg vidrio text-brand-slate hover:text-brand-ink transition">
                      <History size={15} aria-hidden="true" />
                    </button>
                    <div className="order-2 sm:order-none sm:w-28">
                      {!isSelf && (
                        <button type="button" onClick={() => (isActive ? setPorSalir({ user, ...loQueLleva(user) }) : toggleActive(user))} disabled={isSaving || isLastAdmin}
                          title={isLastAdmin ? 'Es el único administrador activo' : undefined}
                          aria-label={isActive ? `Desactivar acceso de ${user.email}` : `Activar acceso de ${user.email}`}
                          className={`w-full h-11 raton:h-9 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg vidrio transition disabled:opacity-50 ${isActive ? 'text-rose-700' : 'text-emerald-800'}`}>
                          {isActive ? <UserX size={14} aria-hidden="true" /> : <UserCheck size={14} aria-hidden="true" />}
                          {isActive ? 'Desactivar' : 'Activar'}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="text-xs text-brand-gray text-center mt-4">
          Quien está sin acceso no puede entrar, ni con Google ni con contraseña.
        </p>
      </div>


      <HistoryModal isOpen={!!historyUser} onClose={() => setHistoryUser(null)}
        item={historyUser ? { nombre: historyUser.nombre || historyUser.email, history: historyUser.history } : null} />
    </main>
  );
};

export default UsersScreen;