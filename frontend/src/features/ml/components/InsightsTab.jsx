import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { Select } from '../../../components/ui/Input';
import { getInsights } from '../api/ml';
import {
  ABC_LABELS, XYZ_LABELS, ABC_OPTIONS, RISK_OPTIONS, ROP_STATUS, STOCKOUT_ALERT, OVERSTOCK_ALERT, pct, num,
} from '../constants';

const riskTone = (v, alert) => {
  const n = Number(v);
  if (n >= alert) return 'text-danger font-medium';
  if (n >= alert / 2) return 'text-warning';
  return 'text-text-secondary';
};

const Range = ({ value, low, high }) => (
  value == null ? '—' : (
    <span title={`Intervalo del 80 %: ${num(low)} a ${num(high)}`}>
      {num(value)} <span className="text-xs text-text-secondary">({num(low, 0)}–{num(high, 0)})</span>
    </span>
  )
);

const columnsFor = (itemType) => [
  {
    key: 'name', label: itemType === 'product' ? 'Producto' : 'Material',
    render: (v, r) => (
      <Link to={`/${itemType === 'product' ? 'products' : 'materials'}/${r.item_id}?tab=forecast`} className="hover:underline">
        <span className="text-accent">{v}</span>
        <span className="block font-mono text-xs text-text-secondary">{r.sku}</span>
      </Link>
    ),
  },
  {
    key: 'abc_class', label: 'Clase',
    render: (v, r) => <span title={`${ABC_LABELS[v]} · ${XYZ_LABELS[r.xyz_class]}`} className="font-mono">{v}{r.xyz_class}</span>,
  },
  { key: 'avg_daily_demand', label: 'Demanda/día', render: (v, r) => `${num(v, 2)} ${r.unit_of_measure}` },
  { key: 'stock_available', label: 'Disponible', render: (v) => num(v, 2) },
  {
    key: 'days_of_cover', label: 'Cobertura',
    render: (v, r) => (
      <span className={v != null && Number(v) < r.lead_time_days ? 'text-danger' : ''} title={`Tiempo de entrega: ${r.lead_time_days} días`}>
        {v == null ? 'sin demanda' : `${num(v, 1)} d`}
        <span className="block text-xs text-text-secondary">entrega {r.lead_time_days} d</span>
      </span>
    ),
  },
  { key: 'forecast_7d', label: 'Próx. 7 días', render: (v, r) => <Range value={v} low={r.forecast_7d_low} high={r.forecast_7d_high} /> },
  { key: 'forecast_30d', label: 'Próx. 30 días', render: (v, r) => <Range value={v} low={r.forecast_30d_low} high={r.forecast_30d_high} /> },
  { key: 'stockout_risk', label: 'Desabasto', render: (v) => <span className={riskTone(v, STOCKOUT_ALERT)}>{pct(v)}</span> },
  { key: 'overstock_risk', label: 'Sobrestock', render: (v) => <span className={riskTone(v, OVERSTOCK_ALERT)}>{pct(v)}</span> },
  {
    key: 'rop_status', label: 'Punto de reorden',
    render: (v, r) => (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <span title="actual → sugerido por el modelo">{num(r.current_reorder_point, 0)} → {num(r.suggested_reorder_point, 0)}</span>
        <Badge variant={ROP_STATUS[v]?.variant} label={ROP_STATUS[v]?.label || v} />
      </div>
    ),
  },
];

export function InsightsTab({ itemType, risk, onRiskChange, refreshKey }) {
  const [rows, setRows] = useState([]);
  const [abc, setAbc] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getInsights({ item_type: itemType, abc, risk })
      .then((d) => { if (!cancelled) { setRows(d.insights); setError(''); } })
      .catch((err) => { if (!cancelled) setError(err.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [itemType, abc, risk, refreshKey]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Clase ABC" value={abc} onChange={(e) => setAbc(e.target.value)} options={ABC_OPTIONS} className="w-48" />
        <Select label="Riesgo" value={risk} onChange={(e) => onRiskChange(e.target.value)} options={RISK_OPTIONS} className="w-60" />
        <p className="ml-auto max-w-xl text-xs text-text-secondary">
          Riesgo de desabasto: probabilidad de que la demanda supere lo disponible antes de que llegue un pedido nuevo.
          Los rangos son el intervalo del 80 %. Clase: valor (ABC) y estabilidad de la demanda (XYZ).
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Table
        columns={columnsFor(itemType)} data={rows} keyField="item_id" loading={loading}
        emptyMsg={abc || risk ? 'Ningún elemento cumple con los filtros' : 'Sin indicadores: entrena el modelo primero'}
      />
    </div>
  );
}
