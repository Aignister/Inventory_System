import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { createMovement, getMovementTypes } from '../../api/movements';
import { getProducts } from '../../api/products';
import { getMaterials } from '../../api/materials';
import { getWarehouses } from '../../api/warehouses';
import { hasRole } from '../../lib/session';

const MOVEMENT_TYPE_LABELS = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  TRANSFER: 'Transferencia',
  ADJUSTMENT: 'Ajuste',
  RETURN: 'Devolución',
};

const QUANTITY_HINTS = {
  ENTRY: 'Cantidad que ingresa al almacén (se suma al stock actual)',
  EXIT: 'Cantidad que sale del almacén (se resta del stock actual)',
  TRANSFER: 'Cantidad a transferir entre almacenes',
  ADJUSTMENT: 'Cantidad FINAL total en el almacén — no es un delta, reemplaza el valor actual de stock',
  RETURN: 'Cantidad que se resta del almacén (devolución a proveedor)',
};

const ITEM_TYPE_OPTIONS = [
  { value: 'product', label: 'Producto' },
  { value: 'material', label: 'Material' },
];

const EMPTY_FORM = {
  movement_type: 'ENTRY',
  item_type: 'product',
  item_id: '',
  warehouse_id: '',
  warehouse_dest_id: '',
  quantity: '',
  unit_cost_at_time: '',
  notes: '',
};

export function MovementFormModal({ isOpen, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [products, setProducts] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [movementTypes, setMovementTypes] = useState(Object.keys(MOVEMENT_TYPE_LABELS));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const canAdjust = hasRole('ADMIN', 'MANAGER');

  useEffect(() => {
    if (!isOpen) return;
    setForm(EMPTY_FORM);
    setError('');
    Promise.all([getProducts(), getMaterials(), getWarehouses(), getMovementTypes()])
      .then(([p, m, w, t]) => {
        setProducts(p.products);
        setMaterials(m.materials);
        setWarehouses(w.warehouses);
        setMovementTypes(t.types);
      })
      .catch((err) => setError(err.message));
  }, [isOpen]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleItemTypeChange = (e) =>
    setForm((f) => ({ ...f, item_type: e.target.value, item_id: '' }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.item_id || !form.warehouse_id || !form.quantity) {
      setError('Ítem, almacén y cantidad son requeridos');
      return;
    }
    if (parseFloat(form.quantity) <= 0) {
      setError('La cantidad debe ser mayor a 0');
      return;
    }
    if (form.movement_type === 'TRANSFER') {
      if (!form.warehouse_dest_id) {
        setError('Selecciona el almacén destino para la transferencia');
        return;
      }
      if (form.warehouse_dest_id === form.warehouse_id) {
        setError('El almacén destino debe ser distinto al almacén origen');
        return;
      }
    }

    const payload = {
      movement_type: form.movement_type,
      warehouse_id: form.warehouse_id,
      warehouse_dest_id: form.movement_type === 'TRANSFER' ? form.warehouse_dest_id : undefined,
      quantity: parseFloat(form.quantity),
      unit_cost_at_time: form.unit_cost_at_time === '' ? undefined : parseFloat(form.unit_cost_at_time),
      notes: form.notes || undefined,
      product_id: form.item_type === 'product' ? form.item_id : undefined,
      material_id: form.item_type === 'material' ? form.item_id : undefined,
    };

    setSaving(true);
    try {
      await createMovement(payload);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const availableTypeOptions = movementTypes
    .filter((t) => t !== 'ADJUSTMENT' || canAdjust)
    .map((t) => ({ value: t, label: MOVEMENT_TYPE_LABELS[t] || t }));

  const itemOptions = [
    { value: '', label: `Selecciona un ${form.item_type === 'product' ? 'producto' : 'material'}` },
    ...(form.item_type === 'product' ? products : materials).map((it) => ({
      value: form.item_type === 'product' ? it.product_id : it.material_id,
      label: `${it.sku} — ${it.name}`,
    })),
  ];

  const warehouseOptions = [
    { value: '', label: 'Selecciona un almacén' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];

  const destWarehouseOptions = [
    { value: '', label: 'Selecciona el almacén destino' },
    ...warehouses
      .filter((w) => w.warehouse_id !== form.warehouse_id)
      .map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nuevo movimiento" size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Tipo de movimiento" value={form.movement_type}
            onChange={handleChange('movement_type')} options={availableTypeOptions}
          />
          <Select
            label="Tipo de ítem" value={form.item_type}
            onChange={handleItemTypeChange} options={ITEM_TYPE_OPTIONS}
          />
        </div>

        <Select
          label={form.item_type === 'product' ? 'Producto' : 'Material'}
          required value={form.item_id}
          onChange={handleChange('item_id')} options={itemOptions}
        />

        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Almacén" required value={form.warehouse_id}
            onChange={handleChange('warehouse_id')} options={warehouseOptions}
          />
          {form.movement_type === 'TRANSFER' && (
            <Select
              label="Almacén destino" required value={form.warehouse_dest_id}
              onChange={handleChange('warehouse_dest_id')} options={destWarehouseOptions}
            />
          )}
        </div>

        <div>
          <Input
            label="Cantidad" type="number" step="0.0001" required
            value={form.quantity} onChange={handleChange('quantity')}
          />
          <p className="mt-1 text-xs text-text-secondary">
            {QUANTITY_HINTS[form.movement_type]}
          </p>
        </div>

        <Input
          label="Costo unitario (opcional)" type="number" step="0.01"
          value={form.unit_cost_at_time} onChange={handleChange('unit_cost_at_time')}
        />
        <Input
          label="Notas (opcional)" value={form.notes} onChange={handleChange('notes')}
        />

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving} className="mt-2">
          Registrar movimiento
        </Button>
      </form>
    </Modal>
  );
}