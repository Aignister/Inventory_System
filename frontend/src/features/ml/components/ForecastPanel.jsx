import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody } from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { fmtDate, timeAgo } from '../../../lib/format';
import { getForecast } from '../api/ml';
import { ForecastChart, ForecastLegend } from './ForecastChart';
import { ABC_LABELS, XYZ_LABELS, ROP_STATUS, STOCKOUT_ALERT, OVERSTOCK_ALERT, pct, num } from '../constants';

const Field = ({ label, value, hint, tone = 'text-text-primary' }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <p className={`text-sm ${tone}`}>{value ?? '—'}</p>
    {hint && <p className="text-xs text-text-secondary">{hint}</p>}
  </div>
);

const ROP_HINT = {
  OK: 'El punto de reorden actual es razonable para la demanda pronosticada.',
  LOW: 'El punto actual está muy por debajo del sugerido: el pedido saldría tarde y habría riesgo de quedarse sin stock.',
  HIGH: 'El punto actual está muy por encima del sugerido: se pide antes de lo necesario e inmoviliza capital.',
};

const TRACK_COLUMNS = (unit) => [
  { key: 'period_start', label: 'Periodo', render: (v, r) => `${fmtDate(v)} – ${fmtDate(r.period_end)}` },
  { key: 'horizon_days', label: 'Horizonte', render: (v) => `${v} días` },
  { key: 'predicted_demand', label: 'Pronóstico', render: (v, r) => `${num(v)} ${unit} (${num(r.confidence_lower, 0)}–${num(r.confidence_upper, 0)})` },
  { key: 'actual_demand', label: 'Real', render: (v) => `${num(v)} ${unit}` },
  {
    key: 'hit', label: 'Dentro del intervalo',
    render: (_, r) => {
      const hit = Number(r.actual_demand) >= Number(r.confidence_lower) && Number(r.actual_demand) <= Number(r.confidence_upper);
      return <Badge variant={hit ? 'success' : 'warning'} label={hit ? 'Sí' : 'No'} />;
    },
  },
];

export function ForecastPanel({ itemType, id, unit }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getForecast(itemType, id)
      .then((d) => { if (!cancelled) { setData(d); setError(''); } })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [itemType, id]);

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-text-secondary">Cargando pronóstico…</p>;

  if (data.predictions.length === 0) {
    return (
      <Card><CardBody>
        <p className="text-sm text-text-primary">Sin pronóstico para este {itemType === 'product' ? 'producto' : 'material'}.</p>
        <p className="mt-1 text-xs text-text-secondary">
          {data.runs.length === 0
            ? 'El modelo aún no se ha entrenado.'
            : 'El modelo solo pronostica elementos activos con al menos unas semanas de demanda registrada; se incluirá en un entrenamiento posterior cuando tenga historial.'}
        </p>
      </CardBody></Card>
    );
  }

  const p7 = data.predictions.find((p) => p.horizon_days === 7);
  const p30 = data.predictions.find((p) => p.horizon_days === 30);
  const i = data.insight;
  const run = data.runs.find((r) => r.horizon_days === 30) || data.runs[0];
  const rop = i && ROP_STATUS[i.rop_status];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Pronóstico de demanda</p>
            <div className="grid grid-cols-2 gap-4">
              <Field
                label="Próximos 7 días" value={p7 ? `${num(p7.predicted_demand)} ${unit}` : null}
                hint={p7 && `entre ${num(p7.confidence_lower, 0)} y ${num(p7.confidence_upper, 0)}`}
              />
              <Field
                label="Próximos 30 días" value={p30 ? `${num(p30.predicted_demand)} ${unit}` : null}
                hint={p30 && `entre ${num(p30.confidence_lower, 0)} y ${num(p30.confidence_upper, 0)}`}
              />
              <Field label="Desde" value={fmtDate((p7 || p30).period_start)} />
              {p30?.seasonality_index != null && (
                <Field label="Estacionalidad (30 d)" value={`×${num(p30.seasonality_index, 2)}`} hint="este periodo el año pasado frente a su promedio" />
              )}
            </div>
          </CardBody>
        </Card>

        {i && (
          <Card>
            <CardBody>
              <p className="mb-3 text-xs font-medium text-text-secondary">Indicadores</p>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Demanda diaria" value={`${num(i.avg_daily_demand, 2)} ${unit}`} hint={`variación ${pct(i.demand_cv)}`} />
                <Field label="Clase" value={`${i.abc_class}${i.xyz_class}`} hint={`${ABC_LABELS[i.abc_class]?.split(' · ')[1] || ''}, ${XYZ_LABELS[i.xyz_class]?.split(' · ')[1] || ''}`} />
                <Field
                  label="Cobertura" value={i.days_of_cover == null ? 'sin demanda' : `${num(i.days_of_cover)} días`}
                  hint={`con ${num(i.stock_available, 2)} ${unit} disponibles`}
                  tone={i.days_of_cover != null && Number(i.days_of_cover) < i.lead_time_days ? 'text-danger' : 'text-text-primary'}
                />
                <Field label="Sin salidas" value={i.days_idle != null ? `${i.days_idle} día(s)` : null} />
                <Field
                  label="Riesgo de desabasto" value={pct(i.stockout_risk)}
                  tone={Number(i.stockout_risk) >= STOCKOUT_ALERT ? 'text-danger' : 'text-text-primary'}
                  hint="antes de que llegue un pedido nuevo"
                />
                <Field
                  label="Riesgo de sobrestock" value={pct(i.overstock_risk)}
                  tone={Number(i.overstock_risk) >= OVERSTOCK_ALERT ? 'text-info' : 'text-text-primary'}
                />
              </div>
            </CardBody>
          </Card>
        )}

        {i && (
          <Card>
            <CardBody>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-medium text-text-secondary">Punto de reorden</p>
                {rop && <Badge variant={rop.variant} label={rop.label} />}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Actual" value={num(i.current_reorder_point, 0)} />
                <Field label="Sugerido" value={num(i.suggested_reorder_point, 1)} hint="demanda en la entrega + seguridad 95 %" />
                <Field label="Stock de seguridad" value={num(i.suggested_safety_stock, 1)} />
                <Field label="Tiempo de entrega" value={`${i.lead_time_days} días`} />
              </div>
              <p className="mt-3 text-xs text-text-secondary">{ROP_HINT[i.rop_status]}</p>
            </CardBody>
          </Card>
        )}
      </div>

      <Card>
        <CardBody>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-medium text-text-secondary">
              Demanda semanal de las últimas {data.history.length} semanas y pronóstico
              {itemType === 'material' && ' (demanda implícita: pedidos de productos × consumo en su receta)'}
            </p>
            <p className="text-xs text-text-secondary">
              Modelo entrenado {timeAgo(run.completed_at)} con datos hasta {fmtDate(data.as_of)} · <Link to="/intelligence" className="text-accent hover:underline">ver precisión</Link>
            </p>
          </div>
          <ForecastChart history={data.history} predictions={data.predictions} asOf={data.as_of} unit={unit} />
          <ForecastLegend />
        </CardBody>
      </Card>

      {data.track_record.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-medium text-text-secondary">Pronósticos anteriores ya cumplidos</p>
          <Table columns={TRACK_COLUMNS(unit)} data={data.track_record.map((r) => ({ ...r, key: `${r.horizon_days}-${r.period_end}` }))} keyField="key" />
        </div>
      )}
    </div>
  );
}
