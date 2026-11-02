import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { receiveOrder, cancelOrder } from '../api/purchasing';
import { getWarehouses } from '../../warehouses/api/warehouses';
import { qty } from '../../../lib/format';

export function ReceiveOrderModal({ order, isOpen, onClose, onDone }) {
  const [values, setValues] = useState({});
  const [warehouseId, setWarehouseId] = useState('');
  const [warehouses, setWarehouses] = useState([]);
  const [document, setDocument] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = (order?.lines || [])
    .map((l) => ({ ...l, max: Number(l.quantity_pending) }))
    .filter((l) => l.max > 0);

  useEffect(() => {
    if (!isOpen) return;
    setError(''); setNotes(''); setDocument('');
    setWarehouseId(order?.warehouse_active ? order.warehouse_id || '' : '');
    setValues(Object.fromEntries(rows.map((r) => [r.line_id, String(r.max)])));
    getWarehouses()
      .then((w) => setWarehouses(w.warehouses.filter((x) => x.warehouse_type !== 'FINISHED_GOODS')))
      .catch((err) => setError(err.message));
  }, [isOpen, order?.order_id]);

  const items = rows
    .map((r) => ({ line_id: r.line_id, quantity: parseFloat(values[r.line_id]) || 0 }))
    .filter((i) => i.quantity > 0);
  const receivesAll = rows.length > 0 && rows.every((r) => (parseFloat(values[r.line_id]) || 0) >= r.max - 1e-9);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!warehouseId) { setError('Selecciona el almacén donde se recibe el material'); return; }
    if (items.length === 0) { setError('Indica al menos una cantidad recibida'); return; }
    const bad = rows.find((r) => (parseFloat(values[r.line_id]) || 0) > r.max + 1e-9);
    if (bad) { setError(`${bad.sku}: solo quedan ${qty(bad.max)} por recibir`); return; }
    setSaving(true);
    try {
      const res = await receiveOrder(order.order_id, {
        warehouse_id: warehouseId, lines: items,
        supplier_document: document || undefined, notes: notes || undefined,
      });
      onDone(res.order, `Recepción ${res.receipt_number} registrada: el inventario se actualizó`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Recibir material — ${order?.order_number || ''}`} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-xs text-text-secondary">
          Registra lo que realmente llegó. Si la entrega es incompleta, la orden queda en <b>Recepción parcial</b> y
          lo pendiente sigue en camino. Cada recepción genera sus entradas de inventario con costo.
        </p>

        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Almacén de recepción" required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}
            options={[{ value: '', label: 'Selecciona el almacén' }, ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name }))]}
          />
          <Input label="Factura o remisión del proveedor" maxLength={60} value={document} onChange={(e) => setDocument(e.target.value)} placeholder="Folio del documento" />
        </div>

        <div className="overflow-x-auto rounded border border-bg-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-bg-border bg-bg-elevated text-xs text-text-secondary">
                <th className="px-3 py-2 text-left font-medium">Material</th>
                <th className="px-3 py-2 text-right font-medium">Pendiente</th>
                <th className="w-36 px-3 py-2 text-left font-medium">Recibido</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line_id} className="border-b border-bg-border last:border-0">
                  <td className="px-3 py-2 text-text-primary"><span className="block font-mono text-xs text-text-secondary">{r.sku}</span>{r.material_name}</td>
                  <td className="px-3 py-2 text-right text-text-primary">{qty(r.max)} {r.unit_of_measure}</td>
                  <td className="px-3 py-2">
                    <Input
                      type="number" step="0.0001" min="0" max={r.max}
                      value={values[r.line_id] ?? ''} onChange={(e) => setValues((s) => ({ ...s, [r.line_id]: e.target.value }))}
                      aria-label={`Cantidad recibida de ${r.sku}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Input label="Notas de la recepción (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Estado del material, transportista…" />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving}>{receivesAll ? 'Registrar recepción completa' : 'Registrar recepción parcial'}</Button>
      </form>
    </Modal>
  );
}

export function CancelPurchaseModal({ order, isOpen, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (isOpen) { setReason(''); setError(''); } }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (reason.trim().length < 3) { setError('Indica el motivo de la cancelación'); return; }
    setSaving(true);
    try {
      const res = await cancelOrder(order.order_id, reason.trim());
      onDone(res.order, 'Orden cancelada');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Cancelar — ${order?.order_number || ''}`} size="sm">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-xs text-text-secondary">
          Solo se pueden cancelar órdenes sin recepciones. Una orden cancelada no se reactiva; si cambia la situación, crea una nueva.
        </p>
        <Input label="Motivo" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. El proveedor no tiene existencias" />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" variant="danger" loading={saving}>Cancelar orden</Button>
      </form>
    </Modal>
  );
}
