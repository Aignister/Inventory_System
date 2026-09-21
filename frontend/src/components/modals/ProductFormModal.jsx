import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { createProduct, updateProduct } from '../../api/products';

const UNIT_OPTIONS = ['PZA', 'KIT', 'MT', 'RLL', 'SAC'].map((u) => ({ value: u, label: u }));

const EMPTY_FORM = {
  sku: '', barcode: '', name: '', category_id: '', unit_of_measure: 'PZA',
  standard_cost: '', list_price: '', weight_kg: '', volume_m3: '',
  reorder_point: '', reorder_quantity: '', lead_time_days: '',
};

export function ProductFormModal({ state, categories, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isOpen = !!state;
  const isEdit = state?.mode === 'edit';

  useEffect(() => {
    if (!state) return;
    if (isEdit) {
      const p = state.product;
      setForm({
        sku: p.sku, barcode: p.barcode || '', name: p.name,
        category_id: p.category_id || '', unit_of_measure: p.unit_of_measure || 'PZA',
        standard_cost: p.standard_cost ?? '', list_price: p.list_price ?? '',
        weight_kg: p.weight_kg ?? '', volume_m3: p.volume_m3 ?? '',
        reorder_point: p.reorder_point ?? '', reorder_quantity: p.reorder_quantity ?? '',
        lead_time_days: p.lead_time_days ?? '',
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

    if (!form.sku || !form.name || !form.category_id) {
      setError('SKU, nombre y categoría son requeridos');
      return;
    }
    if (form.volume_m3 !== '' && parseFloat(form.volume_m3) >= 100) {
      setError('El volumen no puede ser mayor o igual a 100 m³ (máximo permitido: 99.999999)');
      return;
    }

    const payload = {
      ...form,
      standard_cost: form.standard_cost === '' ? undefined : parseFloat(form.standard_cost),
      list_price: form.list_price === '' ? undefined : parseFloat(form.list_price),
      weight_kg: form.weight_kg === '' ? undefined : parseFloat(form.weight_kg),
      volume_m3: form.volume_m3 === '' ? undefined : parseFloat(form.volume_m3),
      reorder_point: form.reorder_point === '' ? undefined : parseInt(form.reorder_point),
      reorder_quantity: form.reorder_quantity === '' ? undefined : parseInt(form.reorder_quantity),
      lead_time_days: form.lead_time_days === '' ? undefined : parseInt(form.lead_time_days),
    };

    setSaving(true);
    try {
      if (isEdit) {
        await updateProduct(state.product.product_id, payload);
      } else {
        await createProduct(payload);
      }
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = [
    { value: '', label: 'Selecciona una categoría' },
    ...categories.map((c) => ({ value: c.category_id, label: c.name })),
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Editar producto' : 'Nuevo producto'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Input label="SKU" required value={form.sku} onChange={handleChange('sku')} disabled={isEdit} />
        <Input label="Código de barras" value={form.barcode} onChange={handleChange('barcode')} />

        <div className="col-span-2">
          <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
        </div>

        <Select
          label="Categoría" required value={form.category_id}
          onChange={handleChange('category_id')} options={categoryOptions}
        />
        <Select
          label="Unidad de medida" value={form.unit_of_measure}
          onChange={handleChange('unit_of_measure')} options={UNIT_OPTIONS}
        />

        <Input label="Costo estándar" type="number" step="0.01" value={form.standard_cost} onChange={handleChange('standard_cost')} />
        <Input label="Precio de lista" type="number" step="0.01" value={form.list_price} onChange={handleChange('list_price')} />

        <Input label="Peso (kg)" type="number" step="0.001" value={form.weight_kg} onChange={handleChange('weight_kg')} />
        <Input
          label="Volumen (m³)" type="number" step="0.000001" max="99.999999"
          value={form.volume_m3} onChange={handleChange('volume_m3')}
        />

        <Input label="Punto de reorden" type="number" value={form.reorder_point} onChange={handleChange('reorder_point')} />
        <Input label="Cantidad de reorden" type="number" value={form.reorder_quantity} onChange={handleChange('reorder_quantity')} />

        <Input label="Lead time (días)" type="number" value={form.lead_time_days} onChange={handleChange('lead_time_days')} />

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}