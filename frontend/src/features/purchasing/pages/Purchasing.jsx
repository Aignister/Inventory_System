import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import { Pagination } from '../../../components/ui/Pagination';
import { getOrders } from '../api/purchasing';
import { getSuppliers } from '../../materials/api/materials';
import { hasRole } from '../../../lib/session';
import { money, fmtDate } from '../../../lib/format';
import { PurchaseFormModal } from '../components/PurchaseFormModal';
import { SuggestionsTab } from '../components/SuggestionsTab';
import { STATUS_OPTIONS } from '../constants';

const PAGE_SIZE = 25;
const TABS = [
  { value: 'orders', label: 'Órdenes' },
  { value: 'suggestions', label: 'Sugerencias de compra' },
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

export default function Purchasing() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'suggestions' ? 'suggestions' : 'orders';
  const setTab = (value) => setParams(value === 'orders' ? {} : { tab: value }, { replace: true });

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [lateOnly, setLateOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState(null);
  const canCreate = hasRole('ADMIN', 'MANAGER');

  const onFilter = (setter) => (value) => { setter(value); setPage(1); };

  useEffect(() => {
    getSuppliers().then((d) => setSuppliers(d.suppliers)).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (tab !== 'orders') return;
    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getOrders({
          search: search || undefined, status: statusFilter || undefined, supplier_id: supplierFilter || undefined,
          late: lateOnly ? 'true' : undefined, date_from: dateFrom || undefined, date_to: dateTo || undefined,
          page, page_size: PAGE_SIZE,
        });
        setOrders(data.orders); setTotal(data.total); setSummary(data.summary);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [tab, search, statusFilter, supplierFilter, lateOnly, dateFrom, dateTo, page]);

  const hasFilters = [search, statusFilter, supplierFilter, dateFrom, dateTo].some(Boolean) || lateOnly;
  const clearFilters = () => { setSearch(''); setStatusFilter(''); setSupplierFilter(''); setLateOnly(false); setDateFrom(''); setDateTo(''); setPage(1); };

  const supplierOptions = [
    { value: '', label: 'Todos los proveedores' },
    ...suppliers.map((s) => ({ value: s.supplier_id, label: s.name })),
  ];

  const columns = [
    { key: 'order_number', label: 'Orden', className: 'font-mono' },
    {
      key: 'supplier_name', label: 'Proveedor',
      render: (v, o) => (<span>{v}<span className="block text-xs text-text-secondary">{o.supplier_code}{o.supplier_reference ? ` · ${o.supplier_reference}` : ''}</span></span>),
    },
    { key: 'order_date', label: 'Fecha', render: (v) => fmtDate(v) },
    {
      key: 'expected_date', label: 'Esperada',
      render: (v, o) => (v ? <span className={o.is_late ? 'text-danger' : ''}>{fmtDate(v)}{o.is_late && <span className="block text-xs">Atrasada</span>}</span> : <span className="text-text-secondary">—</span>),
    },
    { key: 'warehouse', label: 'Almacén', render: (v) => v || '—' },
    {
      key: 'units_received', label: 'Recibido',
      render: (v, o) => {
        if (['DRAFT', 'CANCELLED'].includes(o.status)) return <span className="text-text-secondary">—</span>;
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
          <h1 className="text-lg font-semibold text-text-primary">Compras</h1>
          <p className="mt-1 text-sm text-text-secondary">Órdenes de compra a proveedores, recepciones y sugerencias de reposición</p>
        </div>
        {canCreate && (
          <Button onClick={() => setFormState({ mode: 'create' })}><Plus className="h-4 w-4" /> Nueva orden</Button>
        )}
      </div>

      <div className="mt-6"><Tabs tabs={TABS} active={tab} onChange={setTab} /></div>

      {tab === 'suggestions' ? (
        <div className="mt-4">
          <SuggestionsTab refreshKey={formState === null ? 'idle' : 'open'} onCreate={(prefill) => setFormState({ mode: 'create', prefill })} />
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <SummaryCard label="Órdenes" value={total.toLocaleString('es-MX')} hint={summary ? `${summary.drafts} en borrador` : ''} />
            <SummaryCard label="Comprado (con IVA)" value={summary ? money(summary.purchased_total) : '—'} hint="Pedidas y recibidas" />
            <SummaryCard label="En camino" value={summary ? summary.in_transit : '—'} hint="Pedidas o con recepción parcial" />
            <SummaryCard label="Atrasadas" value={summary ? summary.late : '—'} tone={summary?.late > 0 ? 'text-danger' : ''} hint="Fecha esperada vencida sin recibir" />
          </div>

          <Card className="mt-4">
            <CardBody>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-60 flex-1">
                  <Input placeholder="Buscar por folio, proveedor o referencia…" value={search} onChange={(e) => onFilter(setSearch)(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
                </div>
                <div className="w-52"><Select value={supplierFilter} onChange={(e) => onFilter(setSupplierFilter)(e.target.value)} options={supplierOptions} /></div>
                <div className="w-48"><Select value={statusFilter} onChange={(e) => onFilter(setStatusFilter)(e.target.value)} options={STATUS_OPTIONS} /></div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <div className="w-40"><Input type="date" value={dateFrom} onChange={(e) => onFilter(setDateFrom)(e.target.value)} aria-label="Desde" /></div>
                <span className="pb-2 text-xs text-text-secondary">a</span>
                <div className="w-40"><Input type="date" value={dateTo} onChange={(e) => onFilter(setDateTo)(e.target.value)} aria-label="Hasta" /></div>
                <label className="flex items-center gap-2 pb-2 text-xs text-text-secondary">
                  <input type="checkbox" checked={lateOnly} onChange={(e) => onFilter(setLateOnly)(e.target.checked)} /> Solo atrasadas
                </label>
                {hasFilters && <button onClick={clearFilters} className="pb-2 text-xs text-accent hover:underline">Limpiar filtros</button>}
              </div>
            </CardBody>
          </Card>

          {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

          <div className="mt-4">
            <Table
              columns={columns} data={orders} loading={loading} keyField="order_id"
              onRowClick={(o) => navigate(`/purchasing/${o.order_id}`)}
              emptyMsg="No se encontraron órdenes con estos filtros"
            />
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
          </div>
        </>
      )}

      <PurchaseFormModal
        state={formState}
        suppliers={suppliers}
        onClose={() => setFormState(null)}
        onSaved={(order) => { setFormState(null); navigate(`/purchasing/${order.order_id}`); }}
      />
    </div>
  );
}
