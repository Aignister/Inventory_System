import { useState } from 'react';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input } from '../ui/Input';
import { IconButton } from '../ui/IconButton';
import { createCategory, updateCategory, deleteCategory } from '../../api/products';
import { hasRole } from '../../lib/session';

export function CategoriesModal({ isOpen, onClose, categories, onChanged }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', description: '' });
  const [rowError, setRowError] = useState('');

  const canEdit   = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name) { setError('El nombre es requerido'); return; }
    setSaving(true);
    try {
      await createCategory(form);
      setForm({ name: '', description: '' });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (category) => {
    setEditingId(category.category_id);
    setEditForm({ name: category.name, description: category.description || '' });
    setRowError('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setRowError('');
  };

  const saveEdit = async (categoryId) => {
    setRowError('');
    if (!editForm.name) { setRowError('El nombre es requerido'); return; }
    try {
      await updateCategory(categoryId, editForm);
      setEditingId(null);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  const handleDelete = async (category) => {
    if (!window.confirm(`¿Eliminar la categoría "${category.name}"? Esta acción no se puede deshacer.`)) return;
    setRowError('');
    try {
      await deleteCategory(category.category_id);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Categorías de productos">
      {rowError && (
        <p role="alert" className="mb-3 text-xs text-danger">{rowError}</p>
      )}

      <div className="max-h-72 overflow-y-auto rounded border border-bg-border">
        {categories.length === 0 ? (
          <p className="p-4 text-sm text-text-secondary">Sin categorías registradas.</p>
        ) : (
          <ul className="divide-y divide-bg-border">
            {categories.map((c) => (
              <li key={c.category_id} className="px-4 py-2.5">
                {editingId === c.category_id ? (
                  <div className="flex flex-col gap-2">
                    <Input
                      value={editForm.name}
                      onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="Nombre"
                    />
                    <Input
                      value={editForm.description}
                      onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                      placeholder="Descripción"
                    />
                    <div className="flex justify-end gap-1">
                      <IconButton onClick={() => saveEdit(c.category_id)} label="Guardar">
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
                      <p className="truncate text-sm text-text-primary">{c.name}</p>
                      {c.description && (
                        <p className="truncate text-xs text-text-secondary">{c.description}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && (
                        <IconButton onClick={() => startEdit(c)} label="Editar categoría">
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                      )}
                      {canDelete && (
                        <IconButton onClick={() => handleDelete(c)} label="Eliminar categoría" danger>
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
        <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-3 border-t border-bg-border pt-4">
          <Input
            label="Nueva categoría" required value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Descripción" value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
          {error && <p role="alert" className="text-xs text-danger">{error}</p>}
          <Button type="submit" loading={saving} size="sm" className="self-start">Agregar</Button>
        </form>
      )}
    </Modal>
  );
}