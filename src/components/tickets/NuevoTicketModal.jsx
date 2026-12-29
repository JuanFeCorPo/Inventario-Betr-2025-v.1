// Ticket a nombre de otra persona: T.I. registra lo que le pidieron por chat o en persona.
// Es el mismo formulario del colaborador (ReportarModal), empezando por quién lo pide.
import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import useInventory from '../../hooks/useInventory';
import usePuestos from '../../hooks/usePuestos';
import { personasParaTicket } from '../../utils/tickets';
import { equiposDelPuesto } from '../../utils/puestos';
import ReportarModal from './ReportarModal';

const NuevoTicketModal = ({ db, user, isOpen, onClose, onCrear, tickets, onVerTicket }) => {
  const { items } = useInventory(db, user);
  const { puestos, loading } = usePuestos(db, user);
  const [usuarios, setUsuarios] = useState(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    let vigente = true;
    // Sin la lista de cuentas igual se puede registrar con las personas de los puestos
    getDocs(collection(db, 'users'))
      .then(s => vigente && setUsuarios(s.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(e => { console.error(e); if (vigente) setUsuarios([]); });
    return () => { vigente = false; };
  }, [db, isOpen]);

  const deOtro = useMemo(() => ({
    personas: personasParaTicket(usuarios ?? [], puestos),
    cargando: loading || usuarios === null,
    equiposDe: (lista) => Object.fromEntries(lista.map(p => [p.id, equiposDelPuesto(items, p.id)])),
  }), [usuarios, puestos, loading, items]);

  return <ReportarModal isOpen={isOpen} onClose={onClose} deOtro={deOtro} onEnviar={onCrear} tickets={tickets} onVerTicket={onVerTicket} />;
};

export default NuevoTicketModal;
