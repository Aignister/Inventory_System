import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import { Pagination } from '../../../components/ui/Pagination';
import { getCustomers, getOrders } from '../api/sales';
import { hasRole } from '../../../lib/session';
import { money, fmtDate } from '../../../lib/format';
import { OrderFormModal } from '../components/OrderFormModal';
import { CustomersTab } from '../components/CustomersTab';
import { CHANNEL_LABELS, STATUS_OPTIONS } from '../constants';

const PAGE_SIZE = 25;
const TABS = [
  { value: 'orders', label: 'Órdenes' },
  { value: 'customers', label: 'Clientes' },
];

const isoDate = (d) => d.toLocaleDateString('en-CA');
const PRESETS = [
  { label: 'Hoy', range: () => { const t = isoDate(new Date()); return [t, t]; } },
  { label: '7 días', range: () => { const d = new Date(); d.setDate(d.getDate() - 6); return [isoDate(d), isoDate(new Date())]; } },
  { label: '30 días', range: () => { const d = new Date(); d.setDate(d.getDate() - 29); return [isoDate(d), isoDate(new Date())]; } },
  { label: 'Este mes', range: () => { const d = new Date(); return [isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), isoDate(d)]; } },
  { label: 'Todo', range: () => ['', ''] },
];

function SummaryCard({ label, value, hint, tone = '' }) {
  return (
    <Card>
      <CardBody>
        <p className="text-xs text-text-secondary">{label}</p>
        <p className={`mt-1 text-xl font-semibold ${tone || 'text-text-primary'}`}>{value}</p>
        {hint && <p className="mt-1 text-xs text-text-secondary">{hint}</p>}
      </CardBody>
    </Card>
  );
}

export default function Sales() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [showOrderForm, setShowOrderForm] = useState(false);
  const canCreate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const onFilter = (setter) => (value) => { setter(value); setPage(1); };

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
        search: search || undefined,
        status: statusFilter || undefined,
        customer_id: customerFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        page, page_size: PAGE_SIZE,
      });
      setOrders(data.orders);
      setTotal(data.total);
      setSummary(data.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadCustomers(); }, []);

  useEffect(() => {
    if (tab !== 'orders') return;
    const t = setTimeout(loadOrders, 250);
    return () => clearTimeout(t);
  }, [tab, search, statusFilter, customerFilter, dateFrom, dateTo, page]);

  const applyPreset = (p) => { const [f, t] = p.range(); setDateFrom(f); setDateTo(t); setPage(1); };
  const hasFilters = [search, statusFilter, customerFilter, dateFrom, dateTo].some(Boolean);
  const clearFilters = () => { setSearch(''); setStatusFilter(''); setCustomerFilter(''); setDateFrom(''); setDateTo(''); setPage(1); };

  const customerOptions = [
    { value: '', label: 'Todos los clientes' },
    ...customers.map((c) => ({ value: c.customer_id, label: c.name })),
  ];

  const columns = [
    { key: 'order_number', label: 'Orden', className: 'font-mono' },
    {
      key: 'customer_name', label: 'Cliente',
      render: (v, o) => (<span>{v}<span className="block text-xs text-text-secondary">{o.customer_code} · {CHANNEL_LABELS[o.channel] || o.channel}</span></span>),
    },
    { key: 'order_date', label: 'Fecha', render: (v) => fmtDate(v) },
    {
      key: 'promised_date', label: 'Prometida',
      render: (v, o) => (v ? <span className={o.is_late ? 'text-danger' : ''}>{fmtDate(v)}{o.is_late && <span className="block text-xs">Atrasada</span>}</span> : <span className="text-text-secondary">—</span>),
    },
    { key: 'warehouse', label: 'Almacén', render: (v) => v || '—' },
    {
      key: 'units_shipped', label: 'Surtido',
      render: (v, o) => {
        if (o.status === 'DRAFT' || o.status === 'CANCELLED') return <span className="text-text-secondary">—</span>;
        const pct = Number(o.units_ordered) > 0 ? Math.round((Number(v) / Number(o.units_ordered)) * 100) : 0;
        return (
          <div className="w-24">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-elevated"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${pct}%` }} /></div>
            <span className="text-xs text-text-secondary">{pct}%</span>
          </div>
        );
      },
    },
    { key: 'total_amount', label: 'Total', render: (v) => money(v) },
    { key: 'status', label: 'Estado', render: (v) => <Badge status={v} /> },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Ventas</h1>
          <p className="mt-1 text-sm text-text-secondary">Órdenes de venta, envíos, devoluciones y clientes</p>
        </div>
        {tab === 'orders' && canCreate && (
          <Button onClick={() => setShowOrderForm(true)}><Plus className="h-4 w-4" /> Nueva orden</Button>
        )}
      </div>

      <div className="mt-6"><Tabs tabs={TABS} active={tab} onChange={setTab} /></div>

      {tab === 'customers' ? (
        <div className="mt-4">
          <CustomersTab
            onViewOrders={(customerId) => { setCustomerFilter(customerId); setPage(1); setTab('orders'); }}
            onChanged={loadCustomers}
          />
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <SummaryCard label="Órdenes" value={total.toLocaleString('es-MX')} hint={summary ? `${summary.drafts} en borrador` : ''} />
            <SummaryCard label="Venta (con IVA)" value={summary ? money(summary.sales_total) : '—'} tone="text-success" hint="Confirmadas, enviadas y entregadas" />
            <SummaryCard label="Por surtir" value={summary ? summary.to_fulfill : '—'} hint="Confirmadas o con envío parcial" />
            <SummaryCard label="Atrasadas" value={summary ? summary.late : '—'} tone={summary?.late > 0 ? 'text-danger' : ''} hint="Fecha prometida vencida sin surtir" />
          </div>

          <Card className="mt-4">
            <CardBody>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-60 flex-1">
                  <Input placeholder="Buscar por folio o cliente…" value={search} onChange={(e) => onFilter(setSearch)(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
                </div>
                <div className="w-52"><Select value={customerFilter} onChange={(e) => onFilter(setCustomerFilter)(e.target.value)} options={customerOptions} /></div>
                <div className="w-48"><Select value={statusFilter} onChange={(e) => onFilter(setStatusFilter)(e.target.value)} options={STATUS_OPTIONS} /></div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div className="w-40"><Input type="date" value={dateFrom} onChange={(e) => onFilter(setDateFrom)(e.target.value)} aria-label="Desde" /></div>
                <span className="pb-2 text-xs text-text-secondary">a</span>
                <div className="w-40"><Input type="date" value={dateTo} onChange={(e) => onFilter(setDateTo)(e.target.value)} aria-label="Hasta" /></div>
                <div className="flex gap-1 pb-0.5">
                  {PRESETS.map((p) => (
                    <button key={p.label} onClick={() => applyPreset(p)} className="rounded border border-bg-border px-2.5 py-1.5 text-xs text-text-secondary hover:bg-bg-elevated hover:text-text-primary">{p.label}</button>
                  ))}
                </div>
                {hasFilters && <button onClick={clearFilters} className="pb-2 text-xs text-accent hover:underline">Limpiar filtros</button>}
              </div>
            </CardBody>
          </Card>

          {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

          <div className="mt-4">
            <Table
              columns={columns} data={orders} loading={loading} keyField="order_id"
              onRowClick={(o) => navigate(`/sales/${o.order_id}`)}
              emptyMsg="No se encontraron órdenes con estos filtros"
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
          </div>
        </>
      )}

      <OrderFormModal
        state={showOrderForm ? { mode: 'create' } : null}
        customers={customers}
        onClose={() => setShowOrderForm(false)}
        onSaved={(order) => { setShowOrderForm(false); navigate(`/sales/${order.order_id}`); }}
      />
    </div>
  );
}
