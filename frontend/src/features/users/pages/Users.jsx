import { useEffect, useState } from 'react';
import { History, KeyRound, Pencil, Plus, Power, Search } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { IconButton } from '../../../components/ui/IconButton';
import { getUsers, getRoles, setUserStatus, resetPassword } from '../api/users';
import { getCurrentUser } from '../../../lib/session';
import { fmtDateTime, timeAgo } from '../../../lib/format';
import { ROLE_LABELS, ROLE_VARIANT } from '../constants';
import { UserFormModal } from '../components/UserFormModal';
import { TempPasswordModal } from '../components/TempPasswordModal';
import { UserHistoryModal } from '../components/UserHistoryModal';

export default function Users() {
  const me = getCurrentUser();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [formState, setFormState] = useState(null);
  const [tempPassword, setTempPassword] = useState(null);
  const [historyUser, setHistoryUser] = useState(null);

  const load = async () => {
    try {
      const [u, r] = await Promise.all([getUsers({ search: search || undefined, role: roleFilter || undefined }), getRoles()]);
      setUsers(u.users);
      setRoles(r.roles);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [search, roleFilter]);

  const visible = users.filter((u) => showInactive || u.is_active);
  const activeCount = users.filter((u) => u.is_active).length;
  const inactiveCount = users.length - activeCount;

  const toggleActive = async (u) => {
    const text = u.is_active
      ? `¿Desactivar a ${u.first_name} ${u.last_name}? Sus sesiones abiertas se cierran de inmediato y ya no podrá entrar. Su historial se conserva.`
      : `¿Reactivar a ${u.first_name} ${u.last_name}? Podrá entrar de nuevo con su contraseña actual.`;
    if (!window.confirm(text)) return;
    setError(''); setNotice('');
    try {
      await setUserStatus(u.user_id, !u.is_active);
      setNotice(u.is_active ? 'Usuario desactivado' : 'Usuario reactivado');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const reset = async (u) => {
    if (!window.confirm(`¿Restablecer la contraseña de ${u.first_name} ${u.last_name}? Se genera una temporal, se cierran sus sesiones y deberá cambiarla al entrar.`)) return;
    setError(''); setNotice('');
    try {
      const res = await resetPassword(u.user_id);
      setTempPassword({ email: u.email, name: `${u.first_name} ${u.last_name}`, password: res.temporary_password, reset: true });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    {
      key: 'first_name', label: 'Usuario',
      render: (_, u) => (
        <span>
          {u.first_name} {u.last_name}
          {u.user_id === me?.user_id && <span className="ml-2 text-xs text-text-secondary">(tú)</span>}
          <span className="block text-xs text-text-secondary">{u.email}</span>
        </span>
      ),
    },
    { key: 'role', label: 'Rol', render: (v) => <Badge variant={ROLE_VARIANT[v]} label={ROLE_LABELS[v] || v} /> },
    {
      key: 'is_active', label: 'Estado',
      render: (v, u) => (
        <span className="flex flex-col items-start gap-1">
          <Badge variant={v ? 'success' : 'neutral'} label={v ? 'Activo' : 'Inactivo'} />
          {v && u.must_change_password && <span className="text-xs text-warning">Falta cambiar contraseña</span>}
        </span>
      ),
    },
    {
      key: 'last_login_at', label: 'Último acceso',
      render: (v) => (v ? <span title={fmtDateTime(v)}>{timeAgo(v)}</span> : <span className="text-text-secondary">Nunca</span>),
    },
    { key: 'created_at', label: 'Alta', render: (v) => fmtDateTime(v) },
    {
      key: 'actions', label: '',
      render: (_, u) => {
        const self = u.user_id === me?.user_id;
        return (
          <div className="flex justify-end gap-1">
            <IconButton label="Historial" onClick={() => setHistoryUser(u)}><History className="h-4 w-4" /></IconButton>
            <IconButton label="Editar" onClick={() => setFormState({ mode: 'edit', user: u })}><Pencil className="h-4 w-4" /></IconButton>
            {!self && u.is_active && <IconButton label="Restablecer contraseña" onClick={() => reset(u)}><KeyRound className="h-4 w-4" /></IconButton>}
            {!self && <IconButton label={u.is_active ? 'Desactivar' : 'Reactivar'} danger={u.is_active} onClick={() => toggleActive(u)}><Power className="h-4 w-4" /></IconButton>}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Usuarios</h1>
          <p className="mt-1 text-sm text-text-secondary">Solo los administradores crean cuentas y asignan roles</p>
        </div>
        <Button onClick={() => setFormState({ mode: 'create' })}><Plus className="h-4 w-4" /> Nuevo usuario</Button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {roles.map((r) => (
          <Card key={r.name}>
            <CardBody>
              <p className="text-xs text-text-secondary">{r.label}</p>
              <p className="mt-1 text-xl font-semibold text-text-primary">{r.active_users}</p>
              <p className="mt-1 text-xs text-text-secondary">usuario(s) activo(s)</p>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card className="mt-4">
        <CardBody>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <Input placeholder="Buscar por nombre o correo…" value={search} onChange={(e) => setSearch(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
            </div>
            <div className="w-48">
              <Select
                value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}
                options={[{ value: '', label: 'Todos los roles' }, ...roles.map((r) => ({ value: r.name, label: r.label }))]}
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-xs text-text-secondary">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Mostrar inactivos{inactiveCount > 0 ? ` (${inactiveCount})` : ''}
            </label>
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-success">{notice}</p>}

      <div className="mt-4">
        <Table columns={columns} data={visible} loading={loading} keyField="user_id" emptyMsg={`Sin usuarios (${activeCount} activos)`} />
      </div>

      <UserFormModal
        state={formState} roles={roles} currentUserId={me?.user_id}
        onClose={() => setFormState(null)}
        onSaved={({ user, temporaryPassword }) => {
          setFormState(null);
          if (temporaryPassword) setTempPassword({ email: user.email, name: `${user.first_name} ${user.last_name}`, password: temporaryPassword, reset: false });
          else setNotice('Usuario actualizado');
          load();
        }}
      />
      <TempPasswordModal state={tempPassword} onClose={() => setTempPassword(null)} />
      <UserHistoryModal user={historyUser} onClose={() => setHistoryUser(null)} />
    </div>
  );
}
