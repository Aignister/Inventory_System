import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { createProduct, updateProduct } from '../../products/api/products';
import { UNIT_OPTIONS } from '../../../lib/units';

const EMPTY_FORM = {
  sku: '', barcode: '', name: '', category_id: '', unit_of_measure: 'PZA',
  standard_cost: '', list_price: '', weight_kg: '', volume_m3: '',
  reorder_point: '', reorder_quantity: '', lead_time_days: '',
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

  const cost = parseFloat(form.standard_cost);
  const price = parseFloat(form.list_price);
  const hasPrices = cost >= 0 && price > 0;
  const margin = hasPrices ? ((price - cost) / price) * 100 : null;
  const belowCost = hasPrices && price < cost;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.sku || !form.name || !form.category_id) {
      setError('SKU, nombre y categoría son requeridos');
      return;
    }
    if (!(parseFloat(form.volume_m3) > 0) || parseFloat(form.volume_m3) >= 100) {
      setError('El volumen es requerido: debe ser mayor a 0 y menor a 100 m³');
      return;
    }
    if (belowCost && !window.confirm('El precio de lista es menor al costo estándar (margen negativo). ¿Guardar de todos modos?')) {
      return;
    }

    const payload = {
      ...form,
      standard_cost: form.standard_cost === '' ? undefined : parseFloat(form.standard_cost),
      list_price: form.list_price === '' ? undefined : parseFloat(form.list_price),
      weight_kg: form.weight_kg === '' ? null : parseFloat(form.weight_kg),
      volume_m3: form.volume_m3 === '' ? undefined : parseFloat(form.volume_m3),
      reorder_point: form.reorder_point === '' ? undefined : parseInt(form.reorder_point),
      reorder_quantity: form.reorder_quantity === '' ? undefined : parseInt(form.reorder_quantity),
      lead_time_days: form.lead_time_days === '' ? undefined : parseInt(form.lead_time_days),
    };

    setSaving(true);
    try {
      if (isEdit) {
        const res = await updateProduct(state.product.product_id, payload);
        onSaved(res.product, false);
      } else {
        const res = await createProduct(payload);
        onSaved(res.product, true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = [
    { value: '', label: 'Selecciona una categoría' },
    ...categories
      .filter((c) => c.is_active || c.category_id === form.category_id)
      .map((c) => ({ value: c.category_id, label: c.is_active ? c.name : `${c.name} (inactiva)` })),
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'Editar producto' : 'Nuevo producto'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <Section title="Identificación">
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
        </Section>

        <Section title="Precios y costos" hint="el costo se puede calcular desde la receta">
          <Input label="Costo estándar" type="number" step="0.01" min="0" value={form.standard_cost} onChange={handleChange('standard_cost')} placeholder="0.00" />
          <Input label="Precio de lista" type="number" step="0.01" min="0" value={form.list_price} onChange={handleChange('list_price')} placeholder="0.00" />
          {margin !== null && (
            <p className={`col-span-2 text-xs ${belowCost ? 'text-danger' : 'text-text-secondary'}`}>
              {belowCost
                ? `Margen negativo (${margin.toFixed(1)}%): el precio es menor al costo.`
                : `Margen bruto: ${margin.toFixed(1)}%`}
            </p>
          )}
        </Section>

        <Section title="Dimensiones" hint="el volumen determina cuánto espacio ocupa en el almacén">
          <Input
            label="Volumen (m³)" type="number" step="0.000001" min="0.000001" max="99.999999" required
            value={form.volume_m3} onChange={handleChange('volume_m3')} placeholder="Ej. 0.42"
          />
          <Input label="Peso (kg)" type="number" step="0.001" min="0" value={form.weight_kg} onChange={handleChange('weight_kg')} />
        </Section>

        <Section title="Reabastecimiento" hint="si lo dejas vacío se usa 0 (sin alertas de reorden)">
          <Input label="Punto de reorden" type="number" min="0" value={form.reorder_point} onChange={handleChange('reorder_point')} placeholder="0" />
          <Input label="Cantidad de reorden" type="number" min="0" value={form.reorder_quantity} onChange={handleChange('reorder_quantity')} placeholder="0" />
          <Input label="Lead time (días)" type="number" min="0" value={form.lead_time_days} onChange={handleChange('lead_time_days')} placeholder="0" />
        </Section>

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">
            {isEdit ? 'Guardar cambios' : 'Crear y definir receta'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
