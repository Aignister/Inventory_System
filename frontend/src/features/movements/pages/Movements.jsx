import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Factory, Search, Download, Package, Boxes } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge, { STATUS_LABEL } from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Pagination } from '../../../components/ui/Pagination';
import { getMovements, getMovementTypes, exportMovements } from '../api/movements';
import { getWarehouses } from '../../warehouses/api/warehouses';
import { hasRole } from '../../../lib/session';
import { money, qty, fmtDateTime } from '../../../lib/format';
import { MovementFormModal } from '../components/MovementFormModal';
import { ProductionModal } from '../components/ProductionModal';
import { MovementDetailModal } from '../components/MovementDetailModal';
import { REASON_LABELS, REFERENCE_LABELS, INBOUND_TYPES, OUTBOUND_TYPES } from '../constants';

const PAGE_SIZE = 50;

const KIND_OPTIONS = [
  { value: '', label: 'Productos y materiales' },
  { value: 'product', label: 'Solo productos' },
  { value: 'material', label: 'Solo materiales' },
];

const isoDate = (d) => d.toLocaleDateString('en-CA');

const PRESETS = [
  { label: 'Hoy', range: () => { const t = isoDate(new Date()); return [t, t]; } },
  { label: '7 días', range: () => { const d = new Date(); d.setDate(d.getDate() - 6); return [isoDate(d), isoDate(new Date())]; } },
  { label: '30 días', range: () => { const d = new Date(); d.setDate(d.getDate() - 29); return [isoDate(d), isoDate(new Date())]; } },
  { label: 'Este mes', range: () => { const d = new Date(); return [isoDate(new Date(d.getFullYear(), d.getMonth(), 1)), isoDate(d)]; } },
  { label: 'Todo', range: () => ['', ''] },
];

const itemLink = (m) => (m.product_id ? `/products/${m.product_id}` : `/materials/${m.material_id}`);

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

export default function Movements() {
  const [searchParams] = useSearchParams();
  const [movements, setMovements] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [types, setTypes] = useState([]);
  const [reasons, setReasons] = useState([]);
  const [references, setReferences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [typeFilter, setTypeFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [reasonFilter, setReasonFilter] = useState('');
  const [referenceFilter, setReferenceFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [showForm, setShowForm] = useState(false);
  const [showProduction, setShowProduction] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [exporting, setExporting] = useState(false);

  const canCreate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const onFilter = (setter) => (value) => { setter(value); setPage(1); };

  const filterParams = () => ({
    search: search || undefined,
    movement_type: typeFilter || undefined,
    item_kind: kindFilter || undefined,
    warehouse_id: warehouseFilter || undefined,
    reason_code: reasonFilter || undefined,
    reference_type: referenceFilter || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
  });

  useEffect(() => {
    Promise.all([getWarehouses({ includeInactive: true }), getMovementTypes()])
      .then(([w, t]) => {
        setWarehouses(w.warehouses);
        setTypes(t.types);
        setReasons(t.reasons);
        setReferences(t.references);
      })
      .catch((err) => setError(err.message));
  }, []);

  const loadMovements = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMovements({ ...filterParams(), page, page_size: PAGE_SIZE });
      setMovements(data.movements);
      setTotal(data.total);
      setSummary(data.summary);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadMovements, 250);
    return () => clearTimeout(t);
  }, [search, typeFilter, kindFilter, warehouseFilter, reasonFilter, referenceFilter, dateFrom, dateTo, page]);

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      await exportMovements(filterParams());
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const applyPreset = (preset) => {
    const [from, to] = preset.range();
    setDateFrom(from);
    setDateTo(to);
    setPage(1);
  };

  const clearFilters = () => {
    setSearch(''); setTypeFilter(''); setKindFilter(''); setWarehouseFilter('');
    setReasonFilter(''); setReferenceFilter(''); setDateFrom(''); setDateTo(''); setPage(1);
  };
  const hasFilters = [search, typeFilter, kindFilter, warehouseFilter, reasonFilter, referenceFilter, dateFrom, dateTo].some(Boolean);

  const typeOptions = [{ value: '', label: 'Todos los tipos' }, ...types.map((t) => ({ value: t, label: STATUS_LABEL[t] || t }))];
  const warehouseOptions = [{ value: '', label: 'Todos los almacenes' }, ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name }))];
  const reasonOptions = [{ value: '', label: 'Cualquier motivo' }, ...reasons.map((r) => ({ value: r, label: REASON_LABELS[r] || r }))];
  const referenceOptions = [{ value: '', label: 'Cualquier origen' }, ...references.map((r) => ({ value: r, label: REFERENCE_LABELS[r] || r }))];

  const columns = [
    { key: 'moved_at', label: 'Fecha', render: (v) => <span className="whitespace-nowrap">{fmtDateTime(v)}</span> },
    { key: 'movement_type', label: 'Tipo', render: (v) => <Badge status={v} /> },
    {
      key: 'product_name', label: 'Ítem',
      render: (_, m) => (
        <span className="flex items-start gap-2">
          {m.product_id
            ? <Package className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-label="Producto" />
            : <Boxes className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-label="Material" />}
          <Link to={itemLink(m)} onClick={(e) => e.stopPropagation()} className="hover:text-accent hover:underline">
            <span className="block font-mono text-xs text-text-secondary">{m.product_sku || m.material_sku}</span>
            {m.product_name || m.material_name}
          </Link>
        </span>
      ),
    },
    { key: 'warehouse', label: 'Almacén', render: (v, m) => (m.warehouse_dest ? `${v} → ${m.warehouse_dest}` : v) },
    {
      key: 'quantity', label: 'Cantidad',
      render: (v, m) => {
        const inbound = INBOUND_TYPES.includes(m.movement_type);
        const outbound = OUTBOUND_TYPES.includes(m.movement_type);
        return (
          <span className={`whitespace-nowrap font-medium ${inbound ? 'text-success' : outbound ? 'text-warning' : ''}`}>
            {inbound ? '+' : outbound ? '−' : ''}{qty(v)} <span className="text-xs font-normal text-text-secondary">{m.unit_of_measure}</span>
          </span>
        );
      },
    },
    {
      key: 'balance_after', label: 'Saldo',
      render: (v, m) => (v == null ? '—' : m.balance_after_dest != null ? `${qty(v)} → ${qty(m.balance_after_dest)}` : qty(v)),
    },
    { key: 'value', label: 'Valor', render: (v, m) => (m.movement_type === 'TRANSFER' ? <span className="text-text-secondary">—</span> : money(v)) },
    {
      key: 'reference_type', label: 'Origen / motivo',
      render: (v, m) => (
        <span className="text-xs">
          <span className="block text-text-primary">
            {REFERENCE_LABELS[v] || v || '—'}{m.reference_label && <span className="ml-1 font-mono text-text-secondary">{m.reference_label}</span>}
          </span>
          {m.reason_code && <span className="block text-text-secondary">{REASON_LABELS[m.reason_code] || m.reason_code}</span>}
          {m.document_number && <span className="block text-text-secondary">Folio {m.document_number}</span>}
        </span>
      ),
    },
    { key: 'moved_by', label: 'Usuario', render: (v) => v || '—' },
  ];

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Movimientos</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Kardex de entradas, salidas, transferencias y ajustes de inventario
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport} loading={exporting}>
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          {canCreate && (
            <>
              <Button variant="secondary" onClick={() => setShowProduction(true)}>
                <Factory className="h-4 w-4" />
                Registrar producción
              </Button>
              <Button onClick={() => setShowForm(true)}>
                <Plus className="h-4 w-4" />
                Nuevo movimiento
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          label="Movimientos" value={total.toLocaleString('es-MX')}
          hint={summary ? `${summary.transfers} transferencia(s)` : ''}
        />
        <SummaryCard label="Valor de entradas" value={summary ? money(summary.inbound_value) : '—'} tone="text-success" hint="Entradas, ajustes (+) y devoluciones de cliente" />
        <SummaryCard label="Valor de salidas" value={summary ? money(summary.outbound_value) : '—'} tone="text-warning" hint="Salidas, ajustes (−) y devoluciones a proveedor" />
        <SummaryCard label="Ajustes" value={summary ? summary.adjustments : '—'} hint="Correcciones de inventario con motivo" />
      </div>

      <Card className="mt-4">
        <CardBody>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <Input
                placeholder="Buscar por SKU, nombre, folio u orden…"
                value={search} onChange={(e) => onFilter(setSearch)(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
            <div className="w-44"><Select value={typeFilter} onChange={(e) => onFilter(setTypeFilter)(e.target.value)} options={typeOptions} /></div>
            <div className="w-52"><Select value={kindFilter} onChange={(e) => onFilter(setKindFilter)(e.target.value)} options={KIND_OPTIONS} /></div>
            <div className="w-48"><Select value={warehouseFilter} onChange={(e) => onFilter(setWarehouseFilter)(e.target.value)} options={warehouseOptions} /></div>
            <div className="w-44"><Select value={reasonFilter} onChange={(e) => onFilter(setReasonFilter)(e.target.value)} options={reasonOptions} /></div>
            <div className="w-44"><Select value={referenceFilter} onChange={(e) => onFilter(setReferenceFilter)(e.target.value)} options={referenceOptions} /></div>
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="w-40"><Input type="date" value={dateFrom} onChange={(e) => onFilter(setDateFrom)(e.target.value)} aria-label="Desde" /></div>
            <span className="pb-2 text-xs text-text-secondary">a</span>
            <div className="w-40"><Input type="date" value={dateTo} onChange={(e) => onFilter(setDateTo)(e.target.value)} aria-label="Hasta" /></div>
            <div className="flex gap-1 pb-0.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label} onClick={() => applyPreset(p)}
                  className="rounded border border-bg-border px-2.5 py-1.5 text-xs text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {hasFilters && (
              <button onClick={clearFilters} className="pb-2 text-xs text-accent hover:underline">Limpiar filtros</button>
            )}
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={movements}
          loading={loading}
          keyField="movement_id"
          onRowClick={(m) => setDetailId(m.movement_id)}
          emptyMsg="No se encontraron movimientos con estos filtros"
        />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
      </div>

      <MovementDetailModal movementId={detailId} onClose={() => setDetailId(null)} />

      {canCreate && (
        <>
          <MovementFormModal
            isOpen={showForm}
            onClose={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); loadMovements(); }}
          />
          <ProductionModal
            isOpen={showProduction}
            onClose={() => setShowProduction(false)}
            onSaved={() => { setShowProduction(false); loadMovements(); }}
          />
        </>
      )}
    </div>
  );
}
