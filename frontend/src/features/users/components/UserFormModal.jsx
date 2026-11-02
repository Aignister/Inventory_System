import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { createUser, updateUser } from '../api/users';

export function UserFormModal({ state, roles, currentUserId, onClose, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', role: 'OPERATOR' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    setForm(isEdit
      ? { first_name: state.user.first_name, last_name: state.user.last_name, email: state.user.email, role: state.user.role }
      : { first_name: '', last_name: '', email: '', role: 'OPERATOR' });
  }, [state]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const isSelf = isEdit && state.user.user_id === currentUserId;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.first_name.trim() || !form.last_name.trim()) { setError('Nombre y apellido son requeridos'); return; }
    if (!isEdit && !/^\S+@\S+\.\S+$/.test(form.email.trim())) { setError('Escribe un correo electrónico válido'); return; }

    setSaving(true);
    try {
      if (isEdit) {
        const res = await updateUser(state.user.user_id, { first_name: form.first_name, last_name: form.last_name, role: form.role });
        onSaved({ user: res.user });
      } else {
        const res = await createUser({ ...form, email: form.email.trim() });
        onSaved({ user: res.user, temporaryPassword: res.temporary_password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={!!state} onClose={onClose} title={isEdit ? `Editar a ${state.user.first_name} ${state.user.last_name}` : 'Nuevo usuario'} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Input label="Nombre" required value={form.first_name} onChange={set('first_name')} maxLength={100} />
          <Input label="Apellido" required value={form.last_name} onChange={set('last_name')} maxLength={100} />
          <div className="col-span-2">
            <Input
              label="Correo electrónico" required type="email" value={form.email} onChange={set('email')}
              disabled={isEdit} autoComplete="off"
            />
            {isEdit && <p className="mt-1 text-xs text-text-secondary">El correo es su identificador de acceso y no se modifica.</p>}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-text-secondary">Rol <span className="text-danger">*</span></p>
          <div className="flex flex-col gap-2">
            {roles.map((r) => {
              const locked = isSelf && r.name !== 'ADMIN';
              return (
                <label
                  key={r.name}
                  className={`flex items-start gap-3 rounded border p-3 transition-colors ${
                    form.role === r.name ? 'border-accent bg-accent/5' : 'border-bg-border'
                  } ${locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-bg-elevated'}`}
                >
                  <input
                    type="radio" name="role" className="mt-1" value={r.name} checked={form.role === r.name}
                    disabled={locked} onChange={set('role')}
                  />
                  <span>
                    <span className="block text-sm font-medium text-text-primary">{r.label}</span>
                    <span className="block text-xs text-text-secondary">{r.summary}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {isSelf && <p className="mt-2 text-xs text-text-secondary">No puedes quitarte tu propio rol de administrador.</p>}
        </div>

        {!isEdit && (
          <p className="rounded border border-bg-border bg-bg-elevated px-3 py-2 text-xs text-text-secondary">
            El sistema genera una contraseña temporal que verás una sola vez. La persona deberá cambiarla en su primer acceso.
          </p>
        )}

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving}>{isEdit ? 'Guardar cambios' : 'Crear usuario'}</Button>
      </form>
    </Modal>
  );
}
