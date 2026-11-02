import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { changePassword } from '../features/users/api/users';
import { ROLE_LABELS, ROLE_VARIANT } from '../features/users/constants';
import { getCurrentUser } from '../lib/session';

export default function Account() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const user = getCurrentUser();
  const forced = !!user?.must_change_password;

  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(params.get('force') && forced ? 'Por seguridad debes cambiar tu contraseña temporal antes de continuar.' : '');
  const [saving, setSaving] = useState(false);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.next.length < 8) { setError('La nueva contraseña debe tener al menos 8 caracteres'); return; }
    if (!/[A-Za-z]/.test(form.next) || !/\d/.test(form.next)) { setError('La nueva contraseña debe combinar letras y números'); return; }
    if (form.next !== form.confirm) { setError('La confirmación no coincide con la nueva contraseña'); return; }
    if (form.next === form.current) { setError('La nueva contraseña debe ser distinta de la actual'); return; }

    setSaving(true);
    try {
      const res = await changePassword({ current_password: form.current, new_password: form.next });
      localStorage.setItem('token', res.token);
      localStorage.setItem('user', JSON.stringify(res.user));
      setForm({ current: '', next: '', confirm: '' });
      if (forced) {
        navigate('/dashboard', { replace: true });
      } else {
        setNotice('Contraseña actualizada. Tus otras sesiones abiertas se cerraron.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <h1 className="text-lg font-semibold text-text-primary">Mi cuenta</h1>
      <p className="mt-1 text-sm text-text-secondary">Tus datos de acceso</p>

      <Card className="mt-4">
        <CardBody>
          <div className="grid grid-cols-2 gap-3">
            <div><p className="text-xs text-text-secondary">Nombre</p><p className="text-sm text-text-primary">{user?.first_name} {user?.last_name}</p></div>
            <div><p className="text-xs text-text-secondary">Rol</p><Badge variant={ROLE_VARIANT[user?.role]} label={ROLE_LABELS[user?.role] || user?.role} /></div>
            <div className="col-span-2"><p className="text-xs text-text-secondary">Correo</p><p className="text-sm text-text-primary">{user?.email}</p></div>
          </div>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardBody>
          <p className="mb-3 text-sm font-semibold text-text-primary">Cambiar contraseña</p>
          {notice && <p role="status" className={`mb-3 rounded border px-3 py-2 text-xs ${forced ? 'border-warning/30 bg-warning/10 text-text-primary' : 'border-success/30 bg-success/10 text-success'}`}>{notice}</p>}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4" autoComplete="off">
            <Input label="Contraseña actual" type="password" required value={form.current} onChange={set('current')} autoComplete="current-password" />
            <Input label="Nueva contraseña" type="password" required value={form.next} onChange={set('next')} autoComplete="new-password" />
            <Input label="Confirmar nueva contraseña" type="password" required value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
            <p className="text-xs text-text-secondary">Mínimo 8 caracteres, con letras y números, y sin incluir tu correo.</p>
            {error && <p role="alert" className="text-xs text-danger">{error}</p>}
            <Button type="submit" loading={saving}>Cambiar contraseña</Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
