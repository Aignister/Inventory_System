import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { shipOrder, returnOrder, cancelOrder } from '../api/sales';
import { qty } from '../../../lib/format';
import { RETURN_REASON_OPTIONS } from '../constants';

function QuantityTable({ rows, values, onChange, maxLabel, extra }) {
  return (
    <div className="overflow-x-auto rounded border border-bg-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-bg-border bg-bg-elevated text-xs text-text-secondary">
            <th className="px-3 py-2 text-left font-medium">Producto</th>
            <th className="px-3 py-2 text-right font-medium">{maxLabel}</th>
            {extra && <th className="px-3 py-2 text-right font-medium">{extra.label}</th>}
            <th className="w-32 px-3 py-2 text-left font-medium">Cantidad</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.line_id} className="border-b border-bg-border last:border-0">
              <td className="px-3 py-2 text-text-primary">
                <span className="block font-mono text-xs text-text-secondary">{r.sku}</span>{r.product_name}
              </td>
              <td className="px-3 py-2 text-right text-text-primary">{qty(r.max)} {r.unit_of_measure}</td>
              {extra && <td className="px-3 py-2 text-right text-text-secondary">{extra.render(r)}</td>}
              <td className="px-3 py-2">
                <Input
                  type="number" step="0.0001" min="0" max={r.max}
                  value={values[r.line_id] ?? ''} onChange={(e) => onChange(r.line_id, e.target.value)}
                  aria-label={`Cantidad de ${r.sku}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const buildItems = (rows, values) =>
  rows.map((r) => ({ line_id: r.line_id, quantity: parseFloat(values[r.line_id]) || 0 })).filter((i) => i.quantity > 0);

const exceeds = (rows, values) => rows.find((r) => (parseFloat(values[r.line_id]) || 0) > r.max + 1e-9);

export function ShipOrderModal({ order, isOpen, onClose, onDone }) {
  const [values, setValues] = useState({});
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = (order?.lines || [])
    .map((l) => ({ ...l, max: Number(l.quantity_pending) }))
    .filter((l) => l.max > 0);

  useEffect(() => {
    if (!isOpen) return;
    setError(''); setNotes('');
    setValues(Object.fromEntries(rows.map((r) => [r.line_id, String(r.max)])));
  }, [isOpen, order?.order_id]);

  const items = buildItems(rows, values);
  const shipsAll = rows.length > 0 && rows.every((r) => (parseFloat(values[r.line_id]) || 0) >= r.max - 1e-9);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (items.length === 0) { setError('Indica al menos una cantidad a enviar'); return; }
    const bad = exceeds(rows, values);
    if (bad) { setError(`${bad.sku}: solo quedan ${qty(bad.max)} por enviar`); return; }
    setSaving(true);
    try {
      const res = await shipOrder(order.order_id, { lines: items, notes: notes || undefined });
      onDone(res.order, `Envío ${res.shipment_number} registrado`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Enviar — ${order?.order_number || ''}`} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-xs text-text-secondary">
          Elige cuánto sale en este envío. Si no envías todo, la orden queda en <b>Envío parcial</b> y lo pendiente
          sigue reservado. Al confirmar, la existencia baja del almacén {order?.warehouse}.
        </p>
        <QuantityTable rows={rows} values={values} onChange={(id, v) => setValues((s) => ({ ...s, [id]: v }))} maxLabel="Pendiente" />
        <Input label="Notas del envío (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Transportista, guía, observaciones…" />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving}>{shipsAll ? 'Registrar envío completo' : 'Registrar envío parcial'}</Button>
      </form>
    </Modal>
  );
}

export function ReturnOrderModal({ order, isOpen, onClose, onDone }) {
  const [values, setValues] = useState({});
  const [reason, setReason] = useState('CUSTOMER_REQUEST');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = (order?.lines || [])
    .map((l) => ({ ...l, max: Number(l.quantity_delivered) - Number(l.quantity_returned) }))
    .filter((l) => l.max > 0);

  useEffect(() => {
    if (!isOpen) return;
    setError(''); setNotes(''); setReason('CUSTOMER_REQUEST'); setValues({});
  }, [isOpen, order?.order_id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const items = buildItems(rows, values);
    if (items.length === 0) { setError('Indica al menos una cantidad a devolver'); return; }
    const bad = exceeds(rows, values);
    if (bad) { setError(`${bad.sku}: solo se pueden devolver ${qty(bad.max)}`); return; }
    setSaving(true);
    try {
      const res = await returnOrder(order.order_id, { lines: items, reason_code: reason, notes: notes || undefined });
      onDone(res.order, `Devolución ${res.return_number} registrada`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Registrar devolución — ${order?.order_number || ''}`} size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="text-xs text-text-secondary">
          Lo devuelto regresa al almacén {order?.warehouse} y queda ligado a esta orden. Si el producto llegó dañado,
          entra y se da de baja automáticamente (la existencia no aumenta).
        </p>
        <QuantityTable rows={rows} values={values} onChange={(id, v) => setValues((s) => ({ ...s, [id]: v }))} maxLabel="Devolvible" />
        <Select label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} options={RETURN_REASON_OPTIONS} />
        <Input label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving}>Registrar devolución</Button>
      </form>
    </Modal>
  );
}

export function CancelOrderModal({ order, isOpen, onClose, onDone }) {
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
          {order?.status === 'CONFIRMED'
            ? 'Se libera el stock reservado para esta orden. '
            : ''}
          Una orden cancelada no se puede reactivar; si cambia la situación, crea una nueva.
        </p>
        <Input label="Motivo" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. El cliente ya no la necesita" />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" variant="danger" loading={saving}>Cancelar orden</Button>
      </form>
    </Modal>
  );
}
