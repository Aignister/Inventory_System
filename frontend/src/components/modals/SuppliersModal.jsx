import { useState } from 'react';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input } from '../ui/Input';
import { IconButton } from '../ui/IconButton';
import { createSupplier, updateSupplier, deleteSupplier } from '../../api/materials';
import { hasRole } from '../../lib/session';

const EMPTY_CREATE = { code: '', name: '', contact_name: '', email: '', phone: '', city: '' };

export function SuppliersModal({ isOpen, onClose, suppliers, onChanged }) {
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
      await createSupplier(form);
      setForm(EMPTY_CREATE);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (s) => {
    setEditingId(s.supplier_id);
    setEditForm({
      name: s.name, contact_name: s.contact_name || '',
      email: s.email || '', phone: s.phone || '', city: s.city || '',
    });
    setRowError('');
  };

  const cancelEdit = () => { setEditingId(null); setRowError(''); };

  const saveEdit = async (supplierId) => {
    setRowError('');
    if (!editForm.name) { setRowError('El nombre es requerido'); return; }
    try {
      await updateSupplier(supplierId, editForm);
      setEditingId(null);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  const handleDelete = async (s) => {
    if (!window.confirm(`¿Desactivar el proveedor "${s.name}"?`)) return;
    setRowError('');
    try {
      await deleteSupplier(s.supplier_id);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Proveedores" size="lg">
      {rowError && <p role="alert" className="mb-3 text-xs text-danger">{rowError}</p>}

      <div className="max-h-72 overflow-y-auto rounded border border-bg-border">
        {suppliers.length === 0 ? (
          <p className="p-4 text-sm text-text-secondary">Sin proveedores registrados.</p>
        ) : (
          <ul className="divide-y divide-bg-border">
            {suppliers.map((s) => (
              <li key={s.supplier_id} className="px-4 py-2.5">
                {editingId === s.supplier_id ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nombre" />
                    <Input value={editForm.contact_name} onChange={(e) => setEditForm((f) => ({ ...f, contact_name: e.target.value }))} placeholder="Contacto" />
                    <Input value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} placeholder="Email" />
                    <Input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} placeholder="Teléfono" />
                    <div className="col-span-2">
                      <Input value={editForm.city} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} placeholder="Ciudad" />
                    </div>
                    <div className="col-span-2 flex justify-end gap-1">
                      <IconButton onClick={() => saveEdit(s.supplier_id)} label="Guardar">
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
                      <p className="truncate text-sm text-text-primary">{s.name} <span className="text-text-secondary">· {s.code}</span></p>
                      <p className="truncate text-xs text-text-secondary">
                        {[s.contact_name, s.email, s.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && (
                        <IconButton onClick={() => startEdit(s)} label="Editar proveedor">
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                      )}
                      {canDelete && (
                        <IconButton onClick={() => handleDelete(s)} label="Desactivar proveedor" danger>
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
          <Input label="Código" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="PROV-XXX" />
          <Input label="Nombre" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <Input label="Contacto" value={form.contact_name} onChange={(e) => setForm((f) => ({ ...f, contact_name: e.target.value }))} />
          <Input label="Email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          <Input label="Teléfono" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          <Input label="Ciudad" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
          {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}
          <div className="col-span-2">
            <Button type="submit" loading={saving} size="sm">Agregar proveedor</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}