import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, RefreshCw, Search } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Pagination } from '../../../components/ui/Pagination';
import { getAlerts, acknowledgeAlerts, evaluateAlerts } from '../api/alerts';
import { hasRole } from '../../../lib/session';
import { timeAgo, fmtDateTime, qty } from '../../../lib/format';
import { ALERT_TYPE_LABELS, ENTITY_LABELS, entityPath } from '../constants';

const PAGE_SIZE = 25;
const REFRESH_MS = 60 * 1000;

const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Abiertas' },
  { value: 'PENDING', label: 'Pendientes de atender' },
  { value: 'ACKNOWLEDGED', label: 'Atendidas' },
  { value: 'RESOLVED', label: 'Resueltas' },
  { value: '', label: 'Todas' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'Todas las severidades' },
  { value: 'CRITICAL', label: 'Críticas' },
  { value: 'WARNING', label: 'Alertas' },
  { value: 'INFO', label: 'Informativas' },
];

const SEVERITY_TONE = { CRITICAL: 'text-danger', WARNING: 'text-warning', INFO: 'text-accent' };

function SummaryCard({ label, value, hint, tone = '', active, onClick }) {
  return (
    <button onClick={onClick} className="text-left">
      <Card className={active ? 'border-accent' : 'hover:border-text-secondary/40'}>
        <CardBody>
          <p className="text-xs text-text-secondary">{label}</p>
          <p className={`mt-1 text-xl font-semibold ${tone || 'text-text-primary'}`}>{value}</p>
          {hint && <p className="mt-1 text-xs text-text-secondary">{hint}</p>}
        </CardBody>
      </Card>
    </button>
  );
}

const metricText = (a) => {
  const v = Number(a.metric_value);
  const t = Number(a.threshold_value);
  switch (a.alert_type) {
    case 'WAREHOUSE_FULL': return `${v.toFixed(1)}% de ${t.toFixed(0)}%`;
    case 'ORDER_LATE':
    case 'PURCHASE_LATE': return `${v} día(s)`;
    case 'SLOW_MOVING': return `${v} d (límite ${t})`;
    case 'OUT_OF_STOCK': return `0 (reorden ${qty(t)})`;
    case 'LOW_STOCK': return `${qty(v)} (reorden ${qty(t)})`;
    case 'OVERSTOCK': return `${qty(v)} (límite ${qty(t)})`;
    case 'STOCKOUT_RISK': return `${v.toFixed(0)}% (límite ${t.toFixed(0)}%)`;
    case 'REORDER_REVIEW': return `${qty(v)} (sugerido ${Math.ceil(t)})`;
    default: return `${qty(v)} ${a.details?.operator || ''} ${qty(t)}`;
  }
};

export function AlertsTab({ onSummary }) {
  const [alerts, setAlerts] = useState([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [severityFilter, setSeverityFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);

  const canEvaluate = hasRole('ADMIN', 'MANAGER');
  const onFilter = (setter) => (value) => { setter(value); setPage(1); setSelected(new Set()); };

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await getAlerts({
        search: search || undefined, status: statusFilter || undefined,
        severity: severityFilter || undefined, alert_type: typeFilter || undefined,
        page, page_size: PAGE_SIZE,
      });
      setAlerts(data.alerts);
      setTotal(data.total);
      setSummary(data.summary);
      onSummary?.(data.summary);
      window.dispatchEvent(new Event('alerts:changed'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [search, statusFilter, severityFilter, typeFilter, page]);

  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), REFRESH_MS);
    return () => clearInterval(id);
  }, [search, statusFilter, severityFilter, typeFilter, page]);

  const acknowledge = async (ids) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await acknowledgeAlerts(ids);
      setNotice(res.message);
      setSelected(new Set());
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluate = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await evaluateAlerts();
      const r = res.result;
      setNotice(r ? `Evaluación completada: ${r.created} nueva(s), ${r.resolved} resuelta(s), ${r.active} condición(es) activa(s).` : 'Ya hay una evaluación en curso; se repetirá al terminar.');
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const pendingOnPage = alerts.filter((a) => a.status === 'PENDING');
  const allSelected = pendingOnPage.length > 0 && pendingOnPage.every((a) => selected.has(a.alert_id));
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(pendingOnPage.map((a) => a.alert_id)));

  const typeChips = summary
    ? [{ value: '', label: 'Todas', n: summary.open_total }, ...Object.entries(ALERT_TYPE_LABELS)
        .filter(([key]) => summary.by_type[key]).map(([value, label]) => ({ value, label, n: summary.by_type[value] }))]
    : [];

  const columns = [
    {
      key: 'select',
      label: (
        <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={pendingOnPage.length === 0} aria-label="Seleccionar las pendientes de esta página" />
      ),
      className: 'w-8',
      render: (_, a) => (a.status === 'PENDING'
        ? <input type="checkbox" checked={selected.has(a.alert_id)} onChange={() => toggle(a.alert_id)} aria-label={`Seleccionar ${a.title}`} />
        : null),
    },
    { key: 'severity', label: 'Severidad', render: (v) => <Badge status={v} /> },
    {
      key: 'title', label: 'Alerta',
      render: (v, a) => (
        <span className="block max-w-xl">
          <span className={`font-medium ${SEVERITY_TONE[a.severity] || ''}`}>{ALERT_TYPE_LABELS[a.alert_type]}</span>
          <span className="block text-text-primary">{v}</span>
          <span className="block text-xs text-text-secondary">{a.message}</span>
        </span>
      ),
    },
    {
      key: 'entity_label', label: 'Ver',
      render: (v, a) => {
        const path = entityPath(a.entity_type, a.entity_id);
        return path
          ? <Link to={path} className="text-accent hover:underline">{ENTITY_LABELS[a.entity_type]}</Link>
          : '—';
      },
    },
    { key: 'metric_value', label: 'Medida', render: (_, a) => <span className="whitespace-nowrap text-xs">{metricText(a)}</span> },
    {
      key: 'triggered_at', label: 'Disparada',
      render: (v, a) => (
        <span className="whitespace-nowrap" title={fmtDateTime(v)}>
          {timeAgo(v)}
          {a.resolved_at && <span className="block text-xs text-text-secondary">resuelta {timeAgo(a.resolved_at)}</span>}
        </span>
      ),
    },
    {
      key: 'status', label: 'Estado',
      render: (v, a) => (
        <span>
          <Badge status={v} />
          {v === 'ACKNOWLEDGED' && a.acknowledged_by_name && <span className="block text-xs text-text-secondary">{a.acknowledged_by_name}</span>}
        </span>
      ),
    },
    {
      key: 'actions', label: '', className: 'w-28',
      render: (_, a) => a.status === 'PENDING' && (
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => acknowledge([a.alert_id])}>
          <ShieldCheck className="h-4 w-4" /> Atender
        </Button>
      ),
    },
  ];

  return (
    <div>
      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Críticas abiertas" value={summary ? summary.critical : '—'} tone={summary?.critical > 0 ? 'text-danger' : ''}
          hint="Requieren acción inmediata" active={severityFilter === 'CRITICAL'} onClick={() => onFilter(setSeverityFilter)(severityFilter === 'CRITICAL' ? '' : 'CRITICAL')} />
        <SummaryCard label="Alertas abiertas" value={summary ? summary.warning : '—'} tone={summary?.warning > 0 ? 'text-warning' : ''}
          hint="Conviene revisarlas pronto" active={severityFilter === 'WARNING'} onClick={() => onFilter(setSeverityFilter)(severityFilter === 'WARNING' ? '' : 'WARNING')} />
        <SummaryCard label="Informativas" value={summary ? summary.info : '—'}
          hint="Sobrestock, sin rotación y reorden alto" active={severityFilter === 'INFO'} onClick={() => onFilter(setSeverityFilter)(severityFilter === 'INFO' ? '' : 'INFO')} />
        <SummaryCard label="Sin atender" value={summary ? summary.pending : '—'}
          hint="Pendientes de que alguien las vea" active={statusFilter === 'PENDING'} onClick={() => onFilter(setStatusFilter)(statusFilter === 'PENDING' ? 'OPEN' : 'PENDING')} />
      </div>

      <Card className="mt-4">
        <CardBody>
          <div className="flex flex-wrap items-center gap-2">
            {typeChips.map((c) => (
              <button
                key={c.value || 'all'} onClick={() => onFilter(setTypeFilter)(c.value)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  typeFilter === c.value ? 'border-accent bg-accent/10 text-accent' : 'border-bg-border text-text-secondary hover:text-text-primary'
                }`}
              >
                {c.label} <span className="ml-1 opacity-70">{c.n}</span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <Input placeholder="Buscar por SKU, nombre o texto…" value={search} onChange={(e) => onFilter(setSearch)(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
            </div>
            <div className="w-52"><Select value={statusFilter} onChange={(e) => onFilter(setStatusFilter)(e.target.value)} options={STATUS_OPTIONS} /></div>
            <div className="w-48"><Select value={severityFilter} onChange={(e) => onFilter(setSeverityFilter)(e.target.value)} options={SEVERITY_OPTIONS} /></div>
            {canEvaluate && (
              <Button variant="secondary" onClick={handleEvaluate} loading={busy}><RefreshCw className="h-4 w-4" /> Evaluar ahora</Button>
            )}
          </div>
          <p className="mt-3 text-xs text-text-secondary">
            El sistema revisa el inventario tras cada cambio y cada 5 minutos. "Atender" solo indica que ya viste la alerta;
            se mantiene abierta mientras la condición siga y se resuelve sola cuando deja de cumplirse.
          </p>
        </CardBody>
      </Card>

      {selected.size > 0 && (
        <div className="mt-4 flex items-center justify-between rounded border border-accent/40 bg-accent/10 px-4 py-2 text-sm text-text-primary">
          <span>{selected.size} alerta(s) seleccionada(s)</span>
          <Button size="sm" loading={busy} onClick={() => acknowledge([...selected])}><ShieldCheck className="h-4 w-4" /> Atender seleccionadas</Button>
        </div>
      )}

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-success">{notice}</p>}

      <div className="mt-4">
        <Table
          columns={columns} data={alerts} loading={loading} keyField="alert_id"
          emptyMsg={statusFilter === 'OPEN' ? '¡Sin alertas abiertas! El inventario está dentro de lo esperado.' : 'No hay alertas con estos filtros'}
        />
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
      </div>
    </div>
  );
}
