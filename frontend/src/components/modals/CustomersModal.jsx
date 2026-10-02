import { useState } from 'react';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { IconButton } from '../ui/IconButton';
import { createCustomer, updateCustomer, deleteCustomer } from '../../api/sales';
import { hasRole } from '../../lib/session';

const SEGMENT_OPTIONS = ['GENERAL', 'CORPORATE', 'CONSUMER', 'DISTRIBUTOR', 'HOME_OFFICE']
  .map((s) => ({ value: s, label: s }));

const EMPTY_CREATE = { code: '', name: '', email: '', phone: '', segment: 'GENERAL', city: '' };

export function CustomersModal({ isOpen, onClose, customers, onChanged }) {
  const [form, setForm] = useState(EMPTY_CREATE);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [rowError, setRowError] = useState('');

  const canEdit   = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.code || !form.name) { setError('Código y nombre son requeridos'); return; }
    setSaving(true);
    try {
      await createCustomer(form);
      setForm(EMPTY_CREATE);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.customer_id);
    setEditForm({
      name: c.name, email: c.email || '', phone: c.phone || '',
      segment: c.segment, city: c.city || '',
    });
    setRowError('');
  };

  const cancelEdit = () => { setEditingId(null); setRowError(''); };

  const saveEdit = async (customerId) => {
    setRowError('');
    if (!editForm.name) { setRowError('El nombre es requerido'); return; }
    try {
      await updateCustomer(customerId, editForm);
      setEditingId(null);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`¿Desactivar el cliente "${c.name}"?`)) return;
    setRowError('');
    try {
      await deleteCustomer(c.customer_id);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Clientes" size="lg">
      {rowError && <p role="alert" className="mb-3 text-xs text-danger">{rowError}</p>}

      <div className="max-h-72 overflow-y-auto rounded border border-bg-border">
        {customers.length === 0 ? (
          <p className="p-4 text-sm text-text-secondary">Sin clientes registrados.</p>
        ) : (
          <ul className="divide-y divide-bg-border">
            {customers.map((c) => (
              <li key={c.customer_id} className="px-4 py-2.5">
                {editingId === c.customer_id ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nombre" />
                    <Select
                      value={editForm.segment}
                      onChange={(e) => setEditForm((f) => ({ ...f, segment: e.target.value }))}
                      options={SEGMENT_OPTIONS}
                    />
                    <Input value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} placeholder="Email" />
                    <Input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} placeholder="Teléfono" />
                    <div className="col-span-2">
                      <Input value={editForm.city} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} placeholder="Ciudad" />
                    </div>
                    <div className="col-span-2 flex justify-end gap-1">
                      <IconButton onClick={() => saveEdit(c.customer_id)} label="Guardar">
                        <Check className="h-4 w-4" />
                      </IconButton>
                      <IconButton onClick={cancelEdit} label="Cancelar" danger>
                        <X className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-text-primary">
                        {c.name} <span className="text-text-secondary">· {c.code}</span>
                      </p>
                      <p className="truncate text-xs text-text-secondary">
                        {c.segment} · {[c.email, c.phone].filter(Boolean).join(' · ') || 'Sin contacto'}
                        {' · '}{c.total_orders} orden(es)
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && (
                        <IconButton onClick={() => startEdit(c)} label="Editar cliente">
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                      )}
                      {canDelete && (
                        <IconButton onClick={() => handleDelete(c)} label="Desactivar cliente" danger>
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canEdit && (
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-2 gap-3 border-t border-bg-border pt-4">
          <Input label="Código" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="CLI-XXXX" />
          <Input label="Nombre" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <Select
            label="Segmento" value={form.segment}
            onChange={(e) => setForm((f) => ({ ...f, segment: e.target.value }))}
            options={SEGMENT_OPTIONS}
          />
          <Input label="Ciudad" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
          <Input label="Email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          <Input label="Teléfono" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}
          <div className="col-span-2">
            <Button type="submit" loading={saving} size="sm">Agregar cliente</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}