import { useEffect, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Select } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import { getCustomers, getOrders } from '../api/sales';
import { hasRole } from '../lib/session';
import { CustomersModal } from '../components/modals/CustomersModal';
import { OrderFormModal } from '../components/modals/OrderFormModal';
import { OrderDetailModal } from '../components/modals/OrderDetailModal';

const STATUS_OPTIONS = [
  { value: '', label: 'Todos los estados' },
  ...['DRAFT', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => ({ value: s, label: s })),
];

export default function Sales() {
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');

  const [showCustomers, setShowCustomers] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [detailOrderId, setDetailOrderId] = useState(null);

  const canCreate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const loadCustomers = async () => {
    try {
      const data = await getCustomers();
      setCustomers(data.customers);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadOrders = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getOrders({
        status: statusFilter || undefined,
        customer_id: customerFilter || undefined,
      });
      setOrders(data.orders);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadCustomers(); }, []);

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, customerFilter]);

  const customerOptions = [
    { value: '', label: 'Todos los clientes' },
    ...customers.map((c) => ({ value: c.customer_id, label: c.name })),
  ];

  const columns = [
    { key: 'order_number', label: 'Orden', className: 'font-mono' },
    { key: 'customer_name', label: 'Cliente' },
    {
      key: 'order_date', label: 'Fecha',
      render: (v) => new Date(v).toLocaleDateString('es-MX'),
    },
    { key: 'lines_count', label: 'Líneas' },
    { key: 'total_amount', label: 'Total', render: (v) => `$${Number(v).toFixed(2)}` },
    { key: 'status', label: 'Estado', render: (v) => <Badge status={v} /> },
    {
      key: 'actions', label: '', className: 'w-24',
      render: (_, row) => (
        <Button variant="secondary" size="sm" onClick={() => setDetailOrderId(row.order_id)}>
          Ver
        </Button>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Ventas</h1>
          <p className="mt-1 text-sm text-text-secondary">Órdenes de venta y clientes</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowCustomers(true)}>
            <Users className="h-4 w-4" />
            Clientes
          </Button>
          {canCreate && (
            <Button onClick={() => setShowOrderForm(true)}>
              <Plus className="h-4 w-4" />
              Nueva orden
            </Button>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardBody>
          <div className="flex flex-wrap gap-3">
            <div className="w-56">
              <Select value={customerFilter} onChange={(e) => setCustomerFilter(e.target.value)} options={customerOptions} />
            </div>
            <div className="w-48">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
            </div>
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={orders}
          loading={loading}
          keyField="order_id"
          emptyMsg="No se encontraron órdenes"
        />
      </div>

      <CustomersModal
        isOpen={showCustomers}
        onClose={() => setShowCustomers(false)}
        customers={customers}
        onChanged={loadCustomers}
      />

      <OrderFormModal
        isOpen={showOrderForm}
        onClose={() => setShowOrderForm(false)}
        customers={customers}
        onSaved={() => { setShowOrderForm(false); loadOrders(); }}
      />

      <OrderDetailModal
        orderId={detailOrderId}
        onClose={() => setDetailOrderId(null)}
        onChanged={loadOrders}
      />
    </div>
  );
}