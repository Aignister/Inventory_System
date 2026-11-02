import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { createMaterial, updateMaterial } from '../../materials/api/materials';
import { UNIT_OPTIONS } from '../../../lib/units';

const EMPTY_FORM = {
  sku: '', name: '', description: '', unit_of_measure: 'PZA',
  unit_cost: '', reorder_point: '', reorder_quantity: '',
  lead_time_days: '', lead_time_variance: '', weight_kg: '', volume_m3: '',
};

const Section = ({ title, hint, children }) => (
  <fieldset className="col-span-2 grid grid-cols-2 gap-4 border-t border-bg-border pt-4 first:border-t-0 first:pt-0">
    <legend className="float-left col-span-2 w-full text-xs font-semibold uppercase tracking-wide text-text-secondary">
      {title}
      {hint && <span className="ml-2 font-normal normal-case tracking-normal">— {hint}</span>}
    </legend>
    {children}
  </fieldset>
);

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
    if (!(parseFloat(form.volume_m3) > 0) || parseFloat(form.volume_m3) >= 100) {
      setError('El volumen es requerido: debe ser mayor a 0 y menor a 100 m³');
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
      weight_kg: form.weight_kg === '' ? null : parseFloat(form.weight_kg),
      volume_m3: form.volume_m3 === '' ? undefined : parseFloat(form.volume_m3),
    };

    setSaving(true);
    try {
      if (isEdit) {
        const res = await updateMaterial(state.material.material_id, payload);
        onSaved(res.material, false);
      } else {
        const res = await createMaterial(payload);
        onSaved(res.material, true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Editar material' : 'Nuevo material'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Section title="Identificación">
          <Input label="SKU" required value={form.sku} onChange={handleChange('sku')} disabled={isEdit} />
          <div>
            <Select
              label="Unidad de medida" value={form.unit_of_measure}
              onChange={handleChange('unit_of_measure')} options={UNIT_OPTIONS}
            />
            {isEdit && (
              <p className="mt-1 text-xs text-text-secondary">Solo se puede cambiar mientras el material no tenga movimientos ni recetas.</p>
            )}
          </div>
          <div className="col-span-2">
            <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
          </div>
          <div className="col-span-2">
            <Input label="Descripción" value={form.description} onChange={handleChange('description')} />
          </div>
        </Section>

        <Section title="Costo" hint="el proveedor puede tener su propio precio; este es el costo de referencia">
          <Input label="Costo unitario" type="number" step="0.01" min="0" value={form.unit_cost} onChange={handleChange('unit_cost')} placeholder="0.00" />
          <div />
        </Section>

        <Section title="Dimensiones" hint="el volumen determina cuánto espacio ocupa en el almacén">
          <Input
            label="Volumen (m³)" type="number" step="0.000001" min="0.000001" max="99.999999" required
            value={form.volume_m3} onChange={handleChange('volume_m3')} placeholder="Ej. 0.02"
          />
          <Input label="Peso (kg)" type="number" step="0.001" min="0" value={form.weight_kg} onChange={handleChange('weight_kg')} />
        </Section>

        <Section title="Reabastecimiento" hint="si lo dejas vacío se usa 0 (sin alertas de reorden)">
          <Input label="Punto de reorden" type="number" min="0" value={form.reorder_point} onChange={handleChange('reorder_point')} placeholder="0" />
          <Input label="Cantidad de reorden" type="number" min="0" value={form.reorder_quantity} onChange={handleChange('reorder_quantity')} placeholder="0" />
          <Input label="Lead time (días)" type="number" min="0" value={form.lead_time_days} onChange={handleChange('lead_time_days')} placeholder="0" />
          <Input label="Varianza del lead time (días)" type="number" min="0" value={form.lead_time_variance} onChange={handleChange('lead_time_variance')} placeholder="0" />
        </Section>

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear y asignar proveedor'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
