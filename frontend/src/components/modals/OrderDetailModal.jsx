import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { Select } from '../ui/Input';
import { Table } from '../ui/Table';
import { getOrder, updateOrderStatus } from '../../api/sales';
import { hasRole } from '../../lib/session';

const STATUS_OPTIONS = ['DRAFT', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']
  .map((s) => ({ value: s, label: s }));

const LINES_COLUMNS = [
  { key: 'sku', label: 'SKU', className: 'font-mono' },
  { key: 'product_name', label: 'Producto' },
  { key: 'category_at_sale', label: 'Categoría (al vender)', render: (v) => v || '—' },
  { key: 'quantity_ordered', label: 'Cantidad' },
  { key: 'unit_price', label: 'Precio unit.', render: (v) => `$${Number(v).toFixed(2)}` },
  { key: 'discount_pct', label: 'Desc.', render: (v) => `${(Number(v) * 100).toFixed(2)}%` },
  { key: 'line_total', label: 'Total línea', render: (v) => `$${Number(v).toFixed(2)}` },
];

export function OrderDetailModal({ orderId, onClose, onChanged }) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const canChangeStatus = hasRole('ADMIN', 'MANAGER');

  useEffect(() => {
    if (!orderId) return;
    setLoading(true);
    setError('');
    getOrder(orderId)
      .then((data) => setOrder(data.order))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [orderId]);

  const handleStatusChange = async (e) => {
    const newStatus = e.target.value;
    setSavingStatus(true);
    setError('');
    try {
      await updateOrderStatus(orderId, newStatus);
      const data = await getOrder(orderId);
      setOrder(data.order);
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <Modal isOpen={!!orderId} onClose={onClose} title={order ? order.order_number : 'Orden'} size="xl">
      {loading ? (
        <p className="text-sm text-text-secondary">Cargando…</p>
      ) : error && !order ? (
        <p role="alert" className="text-sm text-danger">{error}</p>
      ) : order ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-3 gap-4 text-sm">
            <Field label="Cliente" value={order.customer_name} />
            <Field label="Canal" value={order.channel} />
            <Field label="Almacén" value={order.warehouse || '—'} />
            <Field label="Fecha de orden" value={new Date(order.order_date).toLocaleDateString('es-MX')} />
            <Field label="Fecha prometida" value={order.promised_date ? new Date(order.promised_date).toLocaleDateString('es-MX') : '—'} />
            <Field label="Total" value={`$${Number(order.total_amount).toFixed(2)}`} />
          </div>

          <div className="flex items-center gap-3">
            <p className="text-xs font-medium text-text-secondary">Estado</p>
            {canChangeStatus ? (
              <div className="w-48">
                <Select
                  value={order.status}
                  onChange={handleStatusChange}
                  options={STATUS_OPTIONS}
                  disabled={savingStatus}
                />
              </div>
            ) : (
              <Badge status={order.status} />
            )}
          </div>

          {error && <p role="alert" className="text-xs text-danger">{error}</p>}

          <div>
            <p className="mb-2 text-xs font-medium text-text-secondary">Líneas de la orden</p>
            <Table
              columns={LINES_COLUMNS}
              data={order.lines || []}
              keyField="line_id"
              emptyMsg="Sin líneas registradas"
            />
          </div>

          {order.notes && (
            <div>
              <p className="mb-1 text-xs font-medium text-text-secondary">Notas</p>
              <p className="text-sm text-text-primary">{order.notes}</p>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="text-text-primary">{value ?? '—'}</p>
    </div>
  );
}