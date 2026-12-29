import { useEffect, useState } from 'react';
import { collection } from 'firebase/firestore';
import { escuchar } from './useConexion';

// Las cuentas de la app, en vivo. null mientras cargan o si no se piden: solo un Administrador
// puede leerlas (ver firestore.rules).
const useUsuarios = (db, activo = true) => {
  const [usuarios, setUsuarios] = useState(null);
  useEffect(() => {
    if (!db || !activo) return undefined;
    return escuchar(collection(db, 'users'), snap => setUsuarios(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
  }, [db, activo]);
  return usuarios;
};

export default useUsuarios;
