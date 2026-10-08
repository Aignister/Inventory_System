import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { createWarehouse, updateWarehouse } from '../api/warehouses';
import { WAREHOUSE_TYPE_OPTIONS } from '../constants';

const EMPTY_FORM = {
  code: '', name: '', warehouse_type: 'MIXED',
  address: '', city: '', state: '',
  total_capacity_m3: '', usable_capacity_m3: '',
  alert_threshold_pct: '80', critical_threshold_pct: '95',
};

// state: null (cerrado) | { mode: 'create' } | { mode: 'edit', warehouse }
export function WarehouseFormModal({ state, onClose, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const w = state.warehouse;
      setForm({
        code: w.code, name: w.name, warehouse_type: w.warehouse_type || 'MIXED',
        address: w.address ?? '', city: w.city ?? '', state: w.state ?? '',
        total_capacity_m3: w.total_capacity_m3 ?? '', usable_capacity_m3: w.usable_capacity_m3 ?? '',
        alert_threshold_pct: w.alert_threshold_pct ?? '', critical_threshold_pct: w.critical_threshold_pct ?? '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [state]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const total = parseFloat(form.total_capacity_m3);
    const usable = form.usable_capacity_m3 === '' ? null : parseFloat(form.usable_capacity_m3);
    const alertPct = parseFloat(form.alert_threshold_pct);
    const criticalPct = parseFloat(form.critical_threshold_pct);

    if (!form.name || (!isEdit && !form.code)) {
      setError('Código y nombre son requeridos');
      return;
    }
    if (!(total > 0)) {
      setError('La capacidad total debe ser mayor a 0');
      return;
    }
    if (usable !== null && (!(usable > 0) || usable > total)) {
      setError('La capacidad útil debe ser mayor a 0 y no puede exceder la capacidad total');
      return;
    }
    if (!(alertPct > 0) || !(criticalPct > alertPct) || criticalPct > 100) {
      setError('Los umbrales deben cumplir: 0 < alerta < crítico ≤ 100');
      return;
    }

    const payload = {
      name: form.name,
      warehouse_type: form.warehouse_type,
      address: form.address || undefined,
      city: form.city || undefined,
      state: form.state || undefined,
      total_capacity_m3: total,
      usable_capacity_m3: usable ?? undefined,
      alert_threshold_pct: alertPct,
      critical_threshold_pct: criticalPct,
    };

    setSaving(true);
    try {
      if (isEdit) {
        await updateWarehouse(state.warehouse.warehouse_id, payload);
      } else {
        await createWarehouse({ ...payload, code: form.code });
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={!!state}
      onClose={onClose}
      title={isEdit ? `Editar almacén — ${state.warehouse.code}` : 'Nuevo almacén'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Input
          label="Código" required value={form.code} onChange={handleChange('code')}
          placeholder="ALM-XXX" disabled={isEdit}
        />
        <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />

        <Select
          label="Tipo de almacén" value={form.warehouse_type}
          onChange={handleChange('warehouse_type')} options={WAREHOUSE_TYPE_OPTIONS}
        />
        <div />

        <div className="col-span-2">
          <Input label="Dirección" value={form.address} onChange={handleChange('address')} />
        </div>
        <Input label="Ciudad" value={form.city} onChange={handleChange('city')} />
        <Input label="Estado" value={form.state} onChange={handleChange('state')} />

        <Input
          label="Capacidad total (m³)" type="number" step="0.01" min="0.01" required
          value={form.total_capacity_m3} onChange={handleChange('total_capacity_m3')}
        />
        <Input
          label="Capacidad útil (m³)" type="number" step="0.01" min="0.01"
          value={form.usable_capacity_m3} onChange={handleChange('usable_capacity_m3')}
          placeholder="Opcional — por defecto la total"
        />

        <Input
          label="Umbral de alerta (%)" type="number" step="0.01" required
          value={form.alert_threshold_pct} onChange={handleChange('alert_threshold_pct')}
        />
        <Input
          label="Umbral crítico (%)" type="number" step="0.01" required
          value={form.critical_threshold_pct} onChange={handleChange('critical_threshold_pct')}
        />

        <p className="col-span-2 text-xs text-text-secondary">
          La ocupación se calcula sobre la capacidad útil (si no se define, sobre la total).
          {isEdit && ' No se puede reducir por debajo del volumen ocupado actual.'}
        </p>

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear almacén'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
