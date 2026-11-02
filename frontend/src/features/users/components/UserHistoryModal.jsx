import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { HistoryTimeline, Pill, Arrow } from '../../../components/shared/HistoryTimeline';
import { getUserHistory } from '../api/users';
import { ROLE_LABELS } from '../constants';

const LABELS = {
  first_name: 'Nombre',
  last_name: 'Apellido',
  role: 'Rol',
};

const renderers = {
  role: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">Rol:</span>
      {c.old && <><Pill muted>{ROLE_LABELS[c.old] || c.old}</Pill><Arrow /></>}<Pill>{ROLE_LABELS[c.new] || c.new}</Pill>
    </p>
  ),
  password_reset: () => <p className="text-sm text-text-primary">Se restableció la contraseña (se generó una temporal)</p>,
  password_changed: () => <p className="text-sm text-text-primary">El usuario cambió su contraseña</p>,
};

export function UserHistoryModal({ user, onClose }) {
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoading(true); setError('');
    getUserHistory(user.user_id)
      .then((d) => setHistory(d.history))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [user]);

  return (
    <Modal isOpen={!!user} onClose={onClose} title={`Historial de ${user?.first_name || ''} ${user?.last_name || ''}`} size="lg">
      {loading ? <p className="text-sm text-text-secondary">Cargando…</p>
        : error ? <p role="alert" className="text-sm text-danger">{error}</p>
        : <HistoryTimeline history={history} labels={LABELS} renderSpecial={renderers} createFields={['role']} noun="Usuario" />}
    </Modal>
  );
}
