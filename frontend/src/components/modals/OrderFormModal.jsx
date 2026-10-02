import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { IconButton } from '../ui/IconButton';
import { createOrder } from '../../api/sales';
import { getProducts } from '../../api/products';

const CHANNEL_OPTIONS = ['DIRECT', 'ONLINE', 'DISTRIBUTOR', 'RETAIL'].map((c) => ({ value: c, label: c }));

const emptyLine = () => ({ product_id: '', quantity_ordered: '', unit_price: '', discount_pct_display: '' });

export function OrderFormModal({ isOpen, onClose, customers, onSaved }) {
  const [customerId, setCustomerId] = useState('');
  const [channel, setChannel] = useState('DIRECT');
  const [orderDate, setOrderDate] = useState('');
  const [promisedDate, setPromisedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([emptyLine()]);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCustomerId(''); setChannel('DIRECT'); setOrderDate(''); setPromisedDate('');
    setNotes(''); setLines([emptyLine()]); setError('');
    getProducts().then((data) => setProducts(data.products)).catch((err) => setError(err.message));
  }, [isOpen]);

  const updateLine = (index, field, value) => {
    setLines((prev) => prev.map((line, i) => {
      if (i !== index) return line;
      const updated = { ...line, [field]: value };
      // Al elegir producto, prellena el precio con el precio de lista —
      // el usuario puede seguir editándolo manualmente después.
      if (field === 'product_id') {
        const product = products.find((p) => p.product_id === value);
        if (product && !updated.unit_price) {
          updated.unit_price = product.list_price;
        }
      }
      return updated;
    }));
  };

  const addLine = () => setLines((prev) => [...prev, emptyLine()]);
  const removeLine = (index) => setLines((prev) => prev.filter((_, i) => i !== index));

  const lineTotal = (line) => {
    const qty = parseFloat(line.quantity_ordered) || 0;
    const price = parseFloat(line.unit_price) || 0;
    const discount = (parseFloat(line.discount_pct_display) || 0) / 100;
    return qty * price * (1 - discount);
  };

  const orderTotal = lines.reduce((sum, l) => sum + lineTotal(l), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!customerId) { setError('Selecciona un cliente'); return; }
    const validLines = lines.filter((l) => l.product_id && l.quantity_ordered && l.unit_price);
    if (validLines.length === 0) { setError('Agrega al menos una línea de producto completa'); return; }

    const productIds = validLines.map((l) => l.product_id);
    if (new Set(productIds).size !== productIds.length) {
      setError('No puedes repetir el mismo producto en más de una línea');
      return;
    }
    for (const l of validLines) {
      const discount = parseFloat(l.discount_pct_display) || 0;
      if (discount < 0 || discount >= 100) {
        setError('El descuento debe estar entre 0 y 99.99%');
        return;
      }
    }

    const payload = {
      customer_id: customerId,
      channel,
      order_date: orderDate || undefined,
      promised_date: promisedDate || undefined,
      notes: notes || undefined,
      lines: validLines.map((l) => ({
        product_id: l.product_id,
        quantity_ordered: parseFloat(l.quantity_ordered),
        unit_price: parseFloat(l.unit_price),
        discount_pct: (parseFloat(l.discount_pct_display) || 0) / 100,
      })),
    };

    setSaving(true);
    try {
      await createOrder(payload);
      onSaved();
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

  const productOptions = [
    { value: '', label: 'Selecciona un producto' },
    ...products.map((p) => ({ value: p.product_id, label: `${p.sku} — ${p.name}` })),
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nueva orden de venta" size="xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <Select label="Cliente" required value={customerId} onChange={(e) => setCustomerId(e.target.value)} options={customerOptions} />
          </div>
          <Select label="Canal" value={channel} onChange={(e) => setChannel(e.target.value)} options={CHANNEL_OPTIONS} />

          <Input label="Fecha de orden" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          <Input label="Fecha prometida" type="date" value={promisedDate} onChange={(e) => setPromisedDate(e.target.value)} />
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-text-secondary">Líneas de la orden</p>
          <div className="flex flex-col gap-2">
            {lines.map((line, index) => (
              <div key={index} className="flex items-end gap-2 rounded border border-bg-border p-3">
                <div className="min-w-50 flex-1">
                  <Select
                    label="Producto" value={line.product_id}
                    onChange={(e) => updateLine(index, 'product_id', e.target.value)}
                    options={productOptions}
                  />
                </div>
                <div className="w-24">
                  <Input
                    label="Cantidad" type="number" step="0.01"
                    value={line.quantity_ordered}
                    onChange={(e) => updateLine(index, 'quantity_ordered', e.target.value)}
                  />
                </div>
                <div className="w-28">
                  <Input
                    label="Precio unit." type="number" step="0.01"
                    value={line.unit_price}
                    onChange={(e) => updateLine(index, 'unit_price', e.target.value)}
                  />
                </div>
                <div className="w-24">
                  <Input
                    label="Desc. (%)" type="number" step="0.01" min="0" max="99.99"
                    value={line.discount_pct_display}
                    onChange={(e) => updateLine(index, 'discount_pct_display', e.target.value)}
                  />
                </div>
                <div className="w-24 pb-2 text-right text-sm text-text-secondary">
                  ${lineTotal(line).toFixed(2)}
                </div>
                <IconButton
                  onClick={() => removeLine(index)}
                  label="Quitar línea"
                  danger
                  className="mb-0.5"
                >
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            ))}
          </div>
          <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={addLine}>
            <Plus className="h-4 w-4" />
            Agregar línea
          </Button>
        </div>

        <Input label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />

        <div className="flex items-center justify-between border-t border-bg-border pt-3">
          <p className="text-sm text-text-secondary">Total estimado</p>
          <p className="text-lg font-semibold text-text-primary">${orderTotal.toFixed(2)}</p>
        </div>

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving}>Crear orden</Button>
      </form>
    </Modal>
  );
}