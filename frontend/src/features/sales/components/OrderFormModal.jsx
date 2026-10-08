import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { IconButton } from '../../../components/ui/IconButton';
import { createOrder, updateOrder } from '../api/sales';
import { getProducts } from '../../products/api/products';
import { getWarehouses, getWarehouse } from '../../warehouses/api/warehouses';
import { money, qty } from '../../../lib/format';
import { CHANNEL_OPTIONS } from '../constants';

const emptyLine = () => ({ product_id: '', quantity_ordered: '', unit_price: '', discount_pct_display: '' });
const dateOnly = (v) => (v ? String(v).slice(0, 10) : '');

export function OrderFormModal({ state, onClose, customers, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [customerId, setCustomerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [channel, setChannel] = useState('DIRECT');
  const [orderDate, setOrderDate] = useState('');
  const [promisedDate, setPromisedDate] = useState('');
  const [taxPct, setTaxPct] = useState('16');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([emptyLine()]);
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [available, setAvailable] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const o = state.order;
      setCustomerId(o.customer_id); setWarehouseId(o.warehouse_id || ''); setChannel(o.channel);
      setOrderDate(dateOnly(o.order_date)); setPromisedDate(dateOnly(o.promised_date));
      setTaxPct(String(Number(o.tax_rate) * 100)); setNotes(o.notes || '');
      setLines(o.lines.map((l) => ({
        product_id: l.product_id, quantity_ordered: String(Number(l.quantity_ordered)),
        unit_price: String(Number(l.unit_price)), discount_pct_display: String(Number(l.discount_pct) * 100),
      })));
    } else {
      setCustomerId(''); setWarehouseId(''); setChannel('DIRECT'); setOrderDate(''); setPromisedDate('');
      setTaxPct('16'); setNotes(''); setLines([emptyLine()]);
    }
    Promise.all([getProducts(), getWarehouses()])
      .then(([p, w]) => { setProducts(p.products); setWarehouses(w.warehouses); })
      .catch((err) => setError(err.message));
  }, [state]);

  useEffect(() => {
    if (!state || !warehouseId) { setAvailable({}); return; }
    let cancelled = false;
    getWarehouse(warehouseId)
      .then((d) => {
        if (cancelled) return;
        setAvailable(Object.fromEntries(d.stock.products.map((p) => [p.product_id, Number(p.quantity_available)])));
      })
      .catch(() => { if (!cancelled) setAvailable({}); });
    return () => { cancelled = true; };
  }, [state, warehouseId]);

  const updateLine = (index, field, value) => {
    setLines((prev) => prev.map((line, i) => {
      if (i !== index) return line;
      const updated = { ...line, [field]: value };
      if (field === 'product_id') {
        const product = products.find((p) => p.product_id === value);
        updated.unit_price = product ? String(Number(product.list_price)) : '';
      }
      return updated;
    }));
  };

  const addLine = () => setLines((prev) => [...prev, emptyLine()]);
  const removeLine = (index) => setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));

  const gross = (l) => (parseFloat(l.quantity_ordered) || 0) * (parseFloat(l.unit_price) || 0);
  const discountOf = (l) => gross(l) * ((parseFloat(l.discount_pct_display) || 0) / 100);
  const lineTotal = (l) => gross(l) - discountOf(l);

  const subtotal = lines.reduce((s, l) => s + gross(l), 0);
  const discount = lines.reduce((s, l) => s + discountOf(l), 0);
  const taxable = subtotal - discount;
  const tax = taxable * ((parseFloat(taxPct) || 0) / 100);
  const total = taxable + tax;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!customerId) { setError('Selecciona un cliente'); return; }
    if (!warehouseId) { setError('Selecciona el almacén desde el que se surtirá la orden'); return; }

    const validLines = lines.filter((l) => l.product_id && l.quantity_ordered && l.unit_price !== '');
    if (validLines.length === 0) { setError('Agrega al menos una línea de producto completa'); return; }

    const productIds = validLines.map((l) => l.product_id);
    if (new Set(productIds).size !== productIds.length) {
      setError('No puedes repetir el mismo producto en más de una línea');
      return;
    }
    for (const l of validLines) {
      const d = parseFloat(l.discount_pct_display) || 0;
      if (d < 0 || d >= 100) { setError('El descuento debe estar entre 0 y 99.99%'); return; }
    }
    const tax_pct = parseFloat(taxPct);
    if (!(tax_pct >= 0 && tax_pct < 100)) { setError('El IVA debe estar entre 0 y 99.99%'); return; }
    if (orderDate && promisedDate && promisedDate < orderDate) {
      setError('La fecha prometida no puede ser anterior a la fecha de la orden');
      return;
    }

    const payload = {
      customer_id: customerId,
      warehouse_id: warehouseId,
      channel,
      order_date: orderDate || undefined,
      promised_date: promisedDate || null,
      tax_rate: tax_pct / 100,
      notes: notes || null,
      lines: validLines.map((l) => ({
        product_id: l.product_id,
        quantity_ordered: parseFloat(l.quantity_ordered),
        unit_price: parseFloat(l.unit_price),
        discount_pct: (parseFloat(l.discount_pct_display) || 0) / 100,
      })),
    };

    setSaving(true);
    try {
      if (isEdit) {
        const res = await updateOrder(state.order.order_id, payload);
        onSaved(res.order, false);
      } else {
        const res = await createOrder(payload);
        onSaved(res.order, true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const customerOptions = [
    { value: '', label: 'Selecciona un cliente' },
    ...customers.map((c) => ({ value: c.customer_id, label: `${c.name} (${c.code})` })),
  ];
  const warehouseOptions = [
    { value: '', label: 'Selecciona el almacén que surtirá la orden' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];
  const productOptions = [
    { value: '', label: 'Selecciona un producto' },
    ...products.map((p) => ({ value: p.product_id, label: `${p.sku} — ${p.name}` })),
  ];

  return (
    <Modal isOpen={!!state} onClose={onClose} title={isEdit ? `Editar ${state.order.order_number}` : 'Nueva orden de venta'} size="xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <Select label="Cliente" required value={customerId} onChange={(e) => setCustomerId(e.target.value)} options={customerOptions} />
          </div>
          <Select label="Canal" value={channel} onChange={(e) => setChannel(e.target.value)} options={CHANNEL_OPTIONS} />

          <div className="col-span-3">
            <Select
              label="Almacén que surtirá la orden" required value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)} options={warehouseOptions}
            />
          </div>

          <Input label="Fecha de orden" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          <Input label="Fecha prometida" type="date" value={promisedDate} onChange={(e) => setPromisedDate(e.target.value)} />
          <Input label="IVA (%)" type="number" step="0.01" min="0" max="99.99" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-text-secondary">Líneas de la orden</p>
          <div className="flex flex-col gap-2">
            {lines.map((line, index) => {
              const avail = line.product_id && warehouseId ? available[line.product_id] ?? 0 : null;
              const short = avail !== null && (parseFloat(line.quantity_ordered) || 0) > avail;
              return (
                <div key={index} className="rounded border border-bg-border p-3">
                  <div className="flex items-end gap-2">
                    <div className="min-w-50 flex-1">
                      <Select
                        label="Producto" value={line.product_id}
                        onChange={(e) => updateLine(index, 'product_id', e.target.value)}
                        options={productOptions}
                      />
                    </div>
                    <div className="w-24">
                      <Input label="Cantidad" type="number" step="0.0001" min="0" value={line.quantity_ordered}
                        onChange={(e) => updateLine(index, 'quantity_ordered', e.target.value)} />
                    </div>
                    <div className="w-28">
                      <Input label="Precio unit." type="number" step="0.01" min="0" value={line.unit_price}
                        onChange={(e) => updateLine(index, 'unit_price', e.target.value)} />
                    </div>
                    <div className="w-24">
                      <Input label="Desc. (%)" type="number" step="0.01" min="0" max="99.99" value={line.discount_pct_display}
                        onChange={(e) => updateLine(index, 'discount_pct_display', e.target.value)} />
                    </div>
                    <div className="w-28 pb-2 text-right text-sm text-text-primary">{money(lineTotal(line))}</div>
                    <IconButton onClick={() => removeLine(index)} label="Quitar línea" danger className="mb-0.5">
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                  {avail !== null && (
                    <p className={`mt-1.5 text-xs ${short ? 'text-warning' : 'text-text-secondary'}`}>
                      Disponible en este almacén: {qty(avail)}
                      {short && ' — no alcanza para confirmar la orden con esta cantidad (puedes guardarla como borrador)'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={addLine}>
            <Plus className="h-4 w-4" />
            Agregar línea
          </Button>
        </div>

        <Input label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />

        <div className="ml-auto w-full max-w-xs border-t border-bg-border pt-3 text-sm">
          <div className="flex justify-between text-text-secondary"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          {discount > 0 && <div className="flex justify-between text-text-secondary"><span>Descuento</span><span>−{money(discount)}</span></div>}
          <div className="flex justify-between text-text-secondary"><span>IVA ({parseFloat(taxPct) || 0}%)</span><span>{money(tax)}</span></div>
          <div className="mt-1 flex justify-between text-base font-semibold text-text-primary"><span>Total</span><span>{money(total)}</span></div>
        </div>

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving}>{isEdit ? 'Guardar cambios' : 'Crear orden (borrador)'}</Button>
      </form>
    </Modal>
  );
}
