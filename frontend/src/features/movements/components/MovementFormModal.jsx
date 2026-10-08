import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { STATUS_LABEL } from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { createMovement, getMovementTypes } from '../api/movements';
import { getProducts, getProductStock } from '../../products/api/products';
import { getMaterials, getMaterialStock } from '../../materials/api/materials';
import { getWarehouses } from '../../warehouses/api/warehouses';
import { hasRole } from '../../../lib/session';
import { qty } from '../../../lib/format';
import { REASON_LABELS, INBOUND_TYPES } from '../constants';

const QUANTITY_HINTS = {
  RECEIPT: 'Cantidad que ingresa al almacén (se suma a la existencia)',
  ISSUE: 'Cantidad que sale del almacén (se resta de lo disponible)',
  ADJUSTMENT_IN: 'Cantidad a SUMAR por corrección (no es el total final)',
  ADJUSTMENT_OUT: 'Cantidad a RESTAR por corrección (no es el total final)',
  RETURN_SUPPLIER: 'Cantidad que se devuelve a un proveedor (solo materiales)',
};

const FORCED_ITEM_TYPE = { RETURN_SUPPLIER: 'material' };
const REASON_REQUIRED = ['ADJUSTMENT_IN', 'ADJUSTMENT_OUT'];
const REASON_VISIBLE = [...REASON_REQUIRED, 'ISSUE'];

const ITEM_TYPE_OPTIONS = [
  { value: 'product', label: 'Producto' },
  { value: 'material', label: 'Material' },
];

const EMPTY_FORM = {
  movement_type: 'RECEIPT',
  item_type: 'product',
  item_id: '',
  warehouse_id: '',
  quantity: '',
  reason_code: '',
  unit_cost_at_time: '',
  document_number: '',
  notes: '',
};

export function MovementFormModal({ isOpen, onClose, onSaved, initialProductId, initialMaterialId }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [products, setProducts] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [movementTypes, setMovementTypes] = useState(Object.keys(QUANTITY_HINTS));
  const [reasons, setReasons] = useState(Object.keys(REASON_LABELS));
  const [stockRow, setStockRow] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const canAdjust = hasRole('ADMIN', 'MANAGER');
  const forcedItemType = FORCED_ITEM_TYPE[form.movement_type];
  const isInbound = INBOUND_TYPES.includes(form.movement_type);

  useEffect(() => {
    if (!isOpen) return;
    if (initialProductId) setForm({ ...EMPTY_FORM, item_type: 'product', item_id: initialProductId });
    else if (initialMaterialId) setForm({ ...EMPTY_FORM, item_type: 'material', item_id: initialMaterialId });
    else setForm(EMPTY_FORM);
    setError('');
    Promise.all([getProducts(), getMaterials(), getWarehouses(), getMovementTypes()])
      .then(([p, m, w, t]) => {
        setProducts(p.products);
        setMaterials(m.materials);
        setWarehouses(w.warehouses);
        setMovementTypes(t.types.filter((x) => x !== 'TRANSFER' && x !== 'RETURN_CUSTOMER'));
        setReasons(t.reasons);
      })
      .catch((err) => setError(err.message));
  }, [isOpen, initialProductId, initialMaterialId]);

  useEffect(() => {
    if (!isOpen || !form.item_id || !form.warehouse_id) { setStockRow(null); return; }
    let cancelled = false;
    const load = form.item_type === 'product' ? getProductStock : getMaterialStock;
    load(form.item_id)
      .then((d) => {
        if (cancelled) return;
        setStockRow(d.stock.find((s) => s.warehouse_id === form.warehouse_id) || { quantity_on_hand: 0, quantity_available: 0 });
      })
      .catch(() => { if (!cancelled) setStockRow(null); });
    return () => { cancelled = true; };
  }, [isOpen, form.item_id, form.item_type, form.warehouse_id]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleTypeChange = (e) => {
    const movement_type = e.target.value;
    setForm((f) => {
      const forced = FORCED_ITEM_TYPE[movement_type];
      return {
        ...f,
        movement_type,
        reason_code: '',
        item_type: forced || f.item_type,
        item_id: forced && forced !== f.item_type ? '' : f.item_id,
      };
    });
  };

  const handleItemTypeChange = (e) =>
    setForm((f) => ({ ...f, item_type: e.target.value, item_id: '' }));

  const quantity = parseFloat(form.quantity);
  const onHand = stockRow ? Number(stockRow.quantity_on_hand) : null;
  const available = stockRow ? Number(stockRow.quantity_available) : null;
  const resulting = onHand !== null && quantity > 0 ? onHand + (isInbound ? quantity : -quantity) : null;
  const insufficient = !isInbound && available !== null && quantity > available;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!form.item_id || !form.warehouse_id || !form.quantity) {
      setError('Ítem, almacén y cantidad son requeridos');
      return;
    }
    if (!(quantity > 0)) {
      setError('La cantidad debe ser mayor a 0');
      return;
    }
    if (REASON_REQUIRED.includes(form.movement_type) && !form.reason_code) {
      setError('Los ajustes requieren un motivo');
      return;
    }
    if (insufficient) {
      setError(`Stock insuficiente. Disponible: ${qty(available)}`);
      return;
    }

    const payload = {
      movement_type: form.movement_type,
      warehouse_id: form.warehouse_id,
      quantity,
      reason_code: REASON_VISIBLE.includes(form.movement_type) && form.reason_code ? form.reason_code : undefined,
      unit_cost_at_time:
        form.movement_type === 'RECEIPT' && form.unit_cost_at_time !== ''
          ? parseFloat(form.unit_cost_at_time)
          : undefined,
      document_number: form.document_number.trim() || undefined,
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
    .filter((t) => canAdjust || !t.startsWith('ADJUSTMENT'))
    .map((t) => ({ value: t, label: STATUS_LABEL[t] || t }));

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

  const reasonOptions = [
    { value: '', label: REASON_REQUIRED.includes(form.movement_type) ? 'Selecciona un motivo' : 'Sin motivo' },
    ...reasons.map((r) => ({ value: r, label: REASON_LABELS[r] || r })),
  ];

  const selectedItem = (form.item_type === 'product' ? products : materials)
    .find((it) => (form.item_type === 'product' ? it.product_id : it.material_id) === form.item_id);
  const unit = selectedItem?.unit_of_measure || '';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nuevo movimiento" size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Tipo de movimiento" value={form.movement_type}
            onChange={handleTypeChange} options={availableTypeOptions}
          />
          <Select
            label="Tipo de ítem" value={form.item_type}
            onChange={handleItemTypeChange} options={ITEM_TYPE_OPTIONS}
            disabled={!!forcedItemType}
          />
        </div>

        <Select
          label={form.item_type === 'product' ? 'Producto' : 'Material'}
          required value={form.item_id}
          onChange={handleChange('item_id')} options={itemOptions}
        />

        <Select
          label="Almacén" required value={form.warehouse_id}
          onChange={handleChange('warehouse_id')} options={warehouseOptions}
        />

        <div>
          <Input
            label={`Cantidad${unit ? ` (${unit})` : ''}`} type="number" step="0.0001" min="0" required
            value={form.quantity} onChange={handleChange('quantity')}
          />
          <p className="mt-1 text-xs text-text-secondary">{QUANTITY_HINTS[form.movement_type]}</p>
        </div>

        {stockRow && (
          <div className={`rounded border px-3 py-2 text-xs ${insufficient ? 'border-danger/40 bg-danger/10 text-danger' : 'border-bg-border bg-bg-elevated text-text-secondary'}`}>
            En este almacén hay <b className="text-text-primary">{qty(onHand)}</b> {unit} (disponibles: {qty(available)}).
            {resulting !== null && !insufficient && <> Después del movimiento: <b className="text-text-primary">{qty(resulting)}</b> {unit}.</>}
            {insufficient && <> No alcanza para sacar {qty(quantity)}.</>}
          </div>
        )}

        {REASON_VISIBLE.includes(form.movement_type) && (
          <Select
            label={REASON_REQUIRED.includes(form.movement_type) ? 'Motivo' : 'Motivo (opcional)'}
            required={REASON_REQUIRED.includes(form.movement_type)}
            value={form.reason_code} onChange={handleChange('reason_code')} options={reasonOptions}
          />
        )}

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Folio del documento (opcional)" value={form.document_number} maxLength={50}
            onChange={handleChange('document_number')} placeholder="Factura, remisión, nota…"
          />
          {form.movement_type === 'RECEIPT' && (
            <Input
              label="Costo unitario de compra (opcional)" type="number" step="0.01" min="0"
              value={form.unit_cost_at_time} onChange={handleChange('unit_cost_at_time')}
            />
          )}
        </div>

        <Input label="Notas (opcional)" value={form.notes} onChange={handleChange('notes')} />

        <p className="text-xs text-text-secondary">
          ¿Vas a mover stock entre almacenes? Hazlo desde el detalle de un almacén, en la pestaña{' '}
          <Link to="/warehouses" onClick={onClose} className="text-accent hover:underline">Transferir</Link>.
          Las devoluciones de clientes se registran desde su{' '}
          <Link to="/sales" onClick={onClose} className="text-accent hover:underline">orden de venta</Link>.
        </p>

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving} className="mt-2">
          Registrar movimiento
        </Button>
      </form>
    </Modal>
  );
}
