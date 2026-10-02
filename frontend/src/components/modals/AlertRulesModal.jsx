import { useState } from 'react';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { IconButton } from '../ui/IconButton';
import { createAlertRule, updateAlertRule, deactivateAlertRule } from '../../api/alerts';
import { hasRole } from '../../lib/session';

const ENTITY_TYPE_OPTIONS = [
  { value: 'WAREHOUSE', label: 'Almacén' },
  { value: 'PRODUCT', label: 'Producto' },
  { value: 'MATERIAL', label: 'Material' },
];

const OPERATOR_OPTIONS = ['>', '>=', '<', '<=', '='].map((op) => ({ value: op, label: op }));

const EMPTY_CREATE = {
  name: '', description: '', entity_type: 'WAREHOUSE',
  metric: '', operator: '>=', threshold_value: '', notify_email: false,
};

export function AlertRulesModal({ isOpen, onClose, rules, onChanged }) {
  const [form, setForm] = useState(EMPTY_CREATE);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [rowError, setRowError] = useState('');

  const canManage = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name || !form.metric || !form.threshold_value) {
      setError('Nombre, métrica y valor umbral son requeridos');
      return;
    }
    setSaving(true);
    try {
      await createAlertRule({ ...form, threshold_value: parseFloat(form.threshold_value) });
      setForm(EMPTY_CREATE);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (rule) => {
    setEditingId(rule.rule_id);
    setEditForm({
      name: rule.name, metric: rule.metric, operator: rule.operator,
      threshold_value: rule.threshold_value, notify_email: rule.notify_email,
    });
    setRowError('');
  };

  const cancelEdit = () => { setEditingId(null); setRowError(''); };

  const saveEdit = async (ruleId) => {
    setRowError('');
    if (!editForm.name || !editForm.metric || !editForm.threshold_value) {
      setRowError('Nombre, métrica y valor umbral son requeridos');
      return;
    }
    try {
      await updateAlertRule(ruleId, { ...editForm, threshold_value: parseFloat(editForm.threshold_value) });
      setEditingId(null);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  const handleDelete = async (rule) => {
    if (!window.confirm(`¿Desactivar la regla "${rule.name}"?`)) return;
    setRowError('');
    try {
      await deactivateAlertRule(rule.rule_id);
      onChanged();
    } catch (err) {
      setRowError(err.message);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Reglas de alerta" size="lg">
      <p className="mb-3 rounded border border-bg-border bg-bg-elevated px-3 py-2 text-xs text-text-secondary">
        Estas reglas se guardan como definiciones, pero hoy ningún proceso las evalúa
        automáticamente — las alertas de almacén activas se generan por los umbrales que
        configuras directamente en cada almacén. Esta gestión queda lista para cuando se
        conecte el motor de evaluación.
      </p>

      {rowError && <p role="alert" className="mb-3 text-xs text-danger">{rowError}</p>}

      <div className="max-h-64 overflow-y-auto rounded border border-bg-border">
        {rules.length === 0 ? (
          <p className="p-4 text-sm text-text-secondary">Sin reglas registradas.</p>
        ) : (
          <ul className="divide-y divide-bg-border">
            {rules.map((r) => (
              <li key={r.rule_id} className="px-4 py-2.5">
                {editingId === r.rule_id ? (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-3">
                      <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nombre" />
                    </div>
                    <Input value={editForm.metric} onChange={(e) => setEditForm((f) => ({ ...f, metric: e.target.value }))} placeholder="Métrica (ej. occupancy_pct)" />
                    <Select value={editForm.operator} onChange={(e) => setEditForm((f) => ({ ...f, operator: e.target.value }))} options={OPERATOR_OPTIONS} />
                    <Input type="number" step="0.01" value={editForm.threshold_value} onChange={(e) => setEditForm((f) => ({ ...f, threshold_value: e.target.value }))} placeholder="Umbral" />
                    <div className="col-span-3 flex justify-end gap-1">
                      <IconButton onClick={() => saveEdit(r.rule_id)} label="Guardar">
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
                      <p className="truncate text-sm text-text-primary">{r.name}</p>
                      <p className="truncate text-xs text-text-secondary">
                        {r.entity_type} · {r.metric} {r.operator} {r.threshold_value} · creada por {r.created_by_name}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canManage && (
                        <IconButton onClick={() => startEdit(r)} label="Editar regla">
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                      )}
                      {canDelete && (
                        <IconButton onClick={() => handleDelete(r)} label="Desactivar regla" danger>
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

      {canManage && (
        <form onSubmit={handleCreate} className="mt-4 grid grid-cols-2 gap-3 border-t border-bg-border pt-4">
          <div className="col-span-2">
            <Input label="Nombre" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <Select
            label="Aplica a" value={form.entity_type}
            onChange={(e) => setForm((f) => ({ ...f, entity_type: e.target.value }))}
            options={ENTITY_TYPE_OPTIONS}
          />
          <Input
            label="Métrica" required value={form.metric}
            onChange={(e) => setForm((f) => ({ ...f, metric: e.target.value }))}
            placeholder="ej. occupancy_pct"
          />
          <Select
            label="Operador" value={form.operator}
            onChange={(e) => setForm((f) => ({ ...f, operator: e.target.value }))}
            options={OPERATOR_OPTIONS}
          />
          <Input
            label="Valor umbral" type="number" step="0.01" required
            value={form.threshold_value}
            onChange={(e) => setForm((f) => ({ ...f, threshold_value: e.target.value }))}
          />
          {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}
          <div className="col-span-2">
            <Button type="submit" loading={saving} size="sm">Agregar regla</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}