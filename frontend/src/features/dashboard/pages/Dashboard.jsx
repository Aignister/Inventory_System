import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, TrendingUp, TrendingDown, Package, Boxes } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Select } from '../../../components/ui/Input';
import { getOverview } from '../api/dashboard';
import { money, qty, fmtDate, timeAgo } from '../../../lib/format';
import { ALERT_TYPE_LABELS, entityPath } from '../../alerts/constants';
import { REFERENCE_LABELS } from '../../movements/constants';
import { SalesChart } from '../components/SalesChart';

const REFRESH_MS = 60 * 1000;
const PERIOD_OPTIONS = [
  { value: '7', label: 'Últimos 7 días' },
  { value: '30', label: 'Últimos 30 días' },
  { value: '90', label: 'Últimos 90 días' },
];

function Widget({ title, subtitle, to, linkLabel = 'Ver todo', children, className = '' }) {
  return (
    <Card className={className}>
      <CardBody>
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
            {subtitle && <p className="text-xs text-text-secondary">{subtitle}</p>}
          </div>
          {to && <Link to={to} className="shrink-0 text-xs text-accent hover:underline">{linkLabel}</Link>}
        </div>
        {children}
      </CardBody>
    </Card>
  );
}

const Empty = ({ children }) => <p className="py-6 text-center text-sm text-text-secondary">{children}</p>;

function Kpi({ label, value, hint, tone = '', to, delta }) {
  const body = (
    <Card className={to ? 'transition-colors hover:border-text-secondary/40' : ''}>
      <CardBody>
        <p className="text-xs text-text-secondary">{label}</p>
        <div className="mt-1 flex items-baseline gap-2">
          <p className={`text-2xl font-semibold ${tone || 'text-text-primary'}`}>{value}</p>
          {delta != null && (
            <span className={`flex items-center gap-0.5 text-xs font-medium ${delta >= 0 ? 'text-success' : 'text-danger'}`}>
              {delta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {Math.abs(delta).toFixed(0)}%
            </span>
          )}
        </div>
        {hint && <p className="mt-1 text-xs text-text-secondary">{hint}</p>}
      </CardBody>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function HealthBar({ icon: Icon, label, h }) {
  const segments = [
    { key: 'ok', label: 'Bien', n: h.ok, cls: 'bg-success' },
    { key: 'low', label: 'Bajo', n: h.low, cls: 'bg-warning' },
    { key: 'out', label: 'Agotado', n: h.out, cls: 'bg-danger' },
  ];
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 text-text-primary"><Icon className="h-3.5 w-3.5 text-text-secondary" />{label}</span>
        <span className="text-text-secondary">{h.total} activos</span>
      </div>
      {h.total === 0 ? (
        <div className="h-2.5 rounded-full bg-bg-elevated" />
      ) : (
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-bg-elevated" role="img"
          aria-label={segments.map((s) => `${s.label}: ${s.n}`).join(', ')}>
          {segments.filter((s) => s.n > 0).map((s) => (
            <div key={s.key} className={s.cls} style={{ width: `${(s.n / h.total) * 100}%` }} title={`${s.label}: ${s.n}`} />
          ))}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-text-secondary">
        {segments.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.cls}`} />{s.label} {s.n}</span>
        ))}
        {h.overstock > 0 && <span className="text-accent">Sobrestock {h.overstock}</span>}
      </div>
    </div>
  );
}

const STATUS_BAR = { OK: 'bg-success', WARNING: 'bg-warning', CRITICAL: 'bg-danger' };

export default function Dashboard() {
  const [days, setDays] = useState('30');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [, tick] = useState(0);

  const load = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      setData(await getOverview(Number(days)));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [days]);

  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), REFRESH_MS);
    const clock = setInterval(() => tick((n) => n + 1), 30000);
    return () => { clearInterval(id); clearInterval(clock); };
  }, [days]);

  if (loading && !data) return <p className="text-sm text-text-secondary">Cargando tablero…</p>;
  if (!data) return <p role="alert" className="text-sm text-danger">{error || 'No se pudo cargar el tablero'}</p>;

  const { inventory_value: inv, sales, fulfillment, stock_health: health, idle_capital: idle, alerts, warehouses, movements } = data;
  const periodLabel = PERIOD_OPTIONS.find((p) => p.value === days)?.label.toLowerCase();
  const topMax = Math.max(...sales.top_products.map((p) => p.revenue), 1);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Dashboard</h1>
          <p className="mt-1 text-sm text-text-secondary">Estado del inventario, ventas y pendientes de un vistazo</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-secondary">Actualizado {timeAgo(data.generated_at)}</span>
          <button onClick={() => load()} className="rounded p-1.5 text-text-secondary hover:bg-bg-elevated hover:text-text-primary" aria-label="Actualizar" title="Actualizar">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <div className="w-44"><Select value={days} onChange={(e) => setDays(e.target.value)} options={PERIOD_OPTIONS} /></div>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Valor del inventario" value={money(inv.total)} to="/warehouses"
          hint={`Producto terminado ${money(inv.products)} · materia prima ${money(inv.materials)}`}
        />
        <Kpi
          label={`Ventas netas (${periodLabel})`} value={money(sales.net)} delta={sales.change_pct} to="/sales"
          hint={`${sales.orders} orden(es) · sin IVA${sales.change_pct == null ? '' : ' · vs periodo anterior'}`}
        />
        <Kpi
          label="Órdenes por surtir" value={fulfillment.to_fulfill} to="/sales"
          tone={fulfillment.late > 0 ? 'text-warning' : ''}
          hint={fulfillment.late > 0 ? `${fulfillment.late} atrasada(s)` : 'Ninguna atrasada'}
        />
        <Kpi
          label="Alertas abiertas" value={alerts.summary.open_total} to="/alerts"
          tone={alerts.summary.critical > 0 ? 'text-danger' : ''}
          hint={`${alerts.summary.critical} crítica(s) · ${alerts.summary.warning} alerta(s) · ${alerts.summary.pending} sin atender`}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Widget title="Venta neta por mes" subtitle="Últimos 6 meses, sin IVA y después de descuentos" className="xl:col-span-2">
          <SalesChart data={sales.monthly} />
        </Widget>

        <Widget title="Salud del stock" subtitle="Según el punto de reorden de cada ítem" to="/alerts" linkLabel="Ver alertas">
          <div className="flex flex-col gap-5">
            <HealthBar icon={Package} label="Productos" h={health.products} />
            <HealthBar icon={Boxes} label="Materiales" h={health.materials} />
          </div>
        </Widget>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Widget title="Ocupación de almacenes" subtitle="Sobre la capacidad útil" to="/warehouses">
          {warehouses.length === 0 ? <Empty>Sin almacenes activos.</Empty> : (
            <ul className="flex flex-col gap-3">
              {warehouses.map((w) => (
                <li key={w.warehouse_id}>
                  <div className="flex items-center justify-between text-sm">
                    <Link to={`/warehouses/${w.warehouse_id}`} className="truncate text-text-primary hover:text-accent hover:underline">{w.name}</Link>
                    <span className="ml-2 shrink-0 font-mono text-xs text-text-secondary">{Number(w.occupancy_pct).toFixed(1)}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-bg-elevated">
                    <div className={`h-2 rounded-full ${STATUS_BAR[w.status] || 'bg-success'}`} style={{ width: `${Math.min(Number(w.occupancy_pct), 100)}%` }} />
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">{Number(w.occupied_volume_m3).toFixed(1)} de {Number(w.capacity_m3).toFixed(0)} m³</p>
                </li>
              ))}
            </ul>
          )}
        </Widget>

        <Widget title="Alertas que requieren atención" subtitle="Las más urgentes primero" to="/alerts">
          {alerts.list.length === 0 ? <Empty>¡Todo en orden! No hay alertas abiertas.</Empty> : (
            <ul className="flex flex-col divide-y divide-bg-border">
              {alerts.list.map((a) => (
                <li key={a.alert_id} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-start gap-2">
                    <Badge status={a.severity} />
                    <div className="min-w-0 flex-1">
                      <Link to={entityPath(a.entity_type, a.entity_id) || '/alerts'} className="block truncate text-sm text-text-primary hover:text-accent hover:underline">{a.title}</Link>
                      <p className="text-xs text-text-secondary">
                        {ALERT_TYPE_LABELS[a.alert_type]} · {timeAgo(a.triggered_at)}{a.status === 'PENDING' ? '' : ' · atendida'}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Widget>

        <Widget title="Órdenes por surtir" subtitle="Ordenadas por fecha prometida" to="/sales">
          {fulfillment.list.length === 0 ? <Empty>No hay órdenes pendientes de surtir.</Empty> : (
            <ul className="flex flex-col divide-y divide-bg-border">
              {fulfillment.list.map((o) => (
                <li key={o.order_id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link to={`/sales/${o.order_id}`} className="font-mono text-sm text-text-primary hover:text-accent hover:underline">{o.order_number}</Link>
                    <p className="truncate text-xs text-text-secondary">{o.customer_name}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-xs ${o.is_late ? 'font-medium text-danger' : 'text-text-secondary'}`}>
                      {o.promised_date ? `${o.is_late ? 'Venció ' : 'Para '}${fmtDate(o.promised_date)}` : 'Sin fecha prometida'}
                    </p>
                    <Badge status={o.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Widget>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Widget title="Productos más vendidos" subtitle={`Por ingreso neto, ${periodLabel}`} to="/products">
          {sales.top_products.length === 0 ? <Empty>Sin ventas en el periodo.</Empty> : (
            <ol className="flex flex-col gap-3">
              {sales.top_products.map((p, i) => (
                <li key={p.product_id}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <Link to={`/products/${p.product_id}`} className="min-w-0 truncate text-text-primary hover:text-accent hover:underline">
                      <span className="mr-2 text-xs text-text-secondary">{i + 1}.</span>{p.name}
                    </Link>
                    <span className="shrink-0 text-text-primary">{money(p.revenue)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg-elevated">
                    <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(p.revenue / topMax) * 100}%` }} />
                  </div>
                  <p className="mt-0.5 text-xs text-text-secondary">{qty(p.units)} unidad(es) · <span className="font-mono">{p.sku}</span></p>
                </li>
              ))}
            </ol>
          )}
        </Widget>

        <Widget title="Capital inmovilizado" subtitle={`Existencias sin salida en más de ${idle.days} días`} to="/products" linkLabel="Ver productos">
          {idle.count === 0 ? <Empty>No hay existencias estancadas.</Empty> : (
            <>
              <p className="text-2xl font-semibold text-warning">{money(idle.value)}</p>
              <p className="mb-3 text-xs text-text-secondary">{idle.count} ítem(s) a costo · los de mayor valor:</p>
              <ul className="flex flex-col divide-y divide-bg-border">
                {idle.top.map((x) => (
                  <li key={`${x.kind}-${x.id}`} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link to={`/${x.kind === 'PRODUCT' ? 'products' : 'materials'}/${x.id}`} className="block truncate text-sm text-text-primary hover:text-accent hover:underline">{x.name}</Link>
                      <p className="text-xs text-text-secondary">{x.kind === 'PRODUCT' ? 'Producto' : 'Material'} · {qty(x.stock)} {x.unit_of_measure} · {x.days} d sin movimiento</p>
                    </div>
                    <span className="shrink-0 text-sm text-text-primary">{money(x.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Widget>

        <Widget title="Movimientos recientes" subtitle={`${movements.period.count} en ${periodLabel} · entradas ${money(movements.period.inbound_value)} · salidas ${money(movements.period.outbound_value)}`} to="/movements">
          {movements.recent.length === 0 ? <Empty>Aún no hay movimientos.</Empty> : (
            <ul className="flex flex-col divide-y divide-bg-border">
              {movements.recent.map((m) => (
                <li key={m.movement_id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-text-primary">{m.product_name || m.material_name}</p>
                    <p className="truncate text-xs text-text-secondary">{m.warehouse} · {REFERENCE_LABELS[m.reference_type] || m.reference_type} · {timeAgo(m.moved_at)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge status={m.movement_type} />
                    <p className="mt-0.5 text-xs text-text-secondary">{qty(m.quantity)} {m.unit_of_measure}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Widget>
      </div>
    </div>
  );
}
