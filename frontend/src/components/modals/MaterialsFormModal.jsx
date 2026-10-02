import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { createMaterial, updateMaterial } from '../../api/materials';

const UNIT_OPTIONS = ['PZA', 'KIT', 'MT', 'RLL', 'SAC'].map((u) => ({ value: u, label: u }));

const EMPTY_FORM = {
  sku: '', name: '', description: '', unit_of_measure: 'PZA',
  unit_cost: '', reorder_point: '', reorder_quantity: '',
  lead_time_days: '', lead_time_variance: '', weight_kg: '', volume_m3: '',
};

export function MaterialFormModal({ state, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isOpen = !!state;
  const isEdit = state?.mode === 'edit';

  useEffect(() => {
    if (!state) return;
    if (isEdit) {
      const m = state.material;
      setForm({
        sku: m.sku, name: m.name, description: m.description || '',
        unit_of_measure: m.unit_of_measure || 'PZA',
        unit_cost: m.unit_cost ?? '', reorder_point: m.reorder_point ?? '',
        reorder_quantity: m.reorder_quantity ?? '', lead_time_days: m.lead_time_days ?? '',
        lead_time_variance: m.lead_time_variance ?? '',
        weight_kg: m.weight_kg ?? '', volume_m3: m.volume_m3 ?? '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setError('');
  }, [state, isEdit]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.sku || !form.name) {
      setError('SKU y nombre son requeridos');
      return;
    }
    if (form.volume_m3 !== '' && parseFloat(form.volume_m3) >= 100) {
      setError('El volumen no puede ser mayor o igual a 100 m³ (máximo permitido: 99.999999)');
      return;
    }
    if (form.weight_kg !== '' && parseFloat(form.weight_kg) >= 100000) {
      setError('El peso no puede ser mayor o igual a 100,000 kg (máximo permitido: 99999.999)');
      return;
    }

    const payload = {
      ...form,
      unit_cost: form.unit_cost === '' ? undefined : parseFloat(form.unit_cost),
      reorder_point: form.reorder_point === '' ? undefined : parseInt(form.reorder_point),
      reorder_quantity: form.reorder_quantity === '' ? undefined : parseInt(form.reorder_quantity),
      lead_time_days: form.lead_time_days === '' ? undefined : parseInt(form.lead_time_days),
      lead_time_variance: form.lead_time_variance === '' ? undefined : parseInt(form.lead_time_variance),
      weight_kg: form.weight_kg === '' ? undefined : parseFloat(form.weight_kg),
      volume_m3: form.volume_m3 === '' ? undefined : parseFloat(form.volume_m3),
    };

    setSaving(true);
    try {
      if (isEdit) {
        await updateMaterial(state.material.material_id, payload);
      } else {
        await createMaterial(payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Editar material' : 'Nuevo material'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Input label="SKU" required value={form.sku} onChange={handleChange('sku')} disabled={isEdit} />
        <Select
          label="Unidad de medida" value={form.unit_of_measure}
          onChange={handleChange('unit_of_measure')} options={UNIT_OPTIONS}
        />

        <div className="col-span-2">
          <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
        </div>
        <div className="col-span-2">
          <Input label="Descripción" value={form.description} onChange={handleChange('description')} />
        </div>

        <Input label="Costo unitario" type="number" step="0.01" value={form.unit_cost} onChange={handleChange('unit_cost')} />
        <Input label="Peso (kg)" type="number" step="0.001" value={form.weight_kg} onChange={handleChange('weight_kg')} />

        <Input
          label="Volumen (m³)" type="number" step="0.000001" max="99.999999"
          value={form.volume_m3} onChange={handleChange('volume_m3')}
        />
        <div />

        <Input label="Punto de reorden" type="number" value={form.reorder_point} onChange={handleChange('reorder_point')} />
        <Input label="Cantidad de reorden" type="number" value={form.reorder_quantity} onChange={handleChange('reorder_quantity')} />

        <Input label="Lead time (días)" type="number" value={form.lead_time_days} onChange={handleChange('lead_time_days')} />
        <Input label="Varianza lead time (días)" type="number" value={form.lead_time_variance} onChange={handleChange('lead_time_variance')} />

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear material'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}