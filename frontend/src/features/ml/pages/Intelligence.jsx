import { useEffect, useRef, useState } from 'react';
import { Card, CardBody } from '../../../components/ui/Card';
import { Tabs } from '../../../components/ui/Tabs';
import { getMlStatus, retrainModel } from '../api/ml';
import { hasRole } from '../../../lib/session';
import { ModelStatus } from '../components/ModelStatus';
import { InsightsTab } from '../components/InsightsTab';

const POLL_MS = 3000;

const SummaryTile = ({ label, value, tone, active, onClick }) => (
  <button
    onClick={onClick}
    className={`rounded-lg border px-4 py-3 text-left transition-colors ${
      active ? 'border-accent bg-accent/10' : 'border-bg-border bg-bg-surface hover:bg-bg-elevated'
    }`}
  >
    <p className="text-xs text-text-secondary">{label}</p>
    <p className={`text-xl font-semibold ${Number(value) > 0 ? tone : 'text-text-primary'}`}>{value}</p>
  </button>
);

export default function Intelligence() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('product');
  const [risk, setRisk] = useState('');
  const [starting, setStarting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const wasRunning = useRef(false);
  const canRetrain = hasRole('ADMIN');

  const load = () => getMlStatus()
    .then((d) => { setStatus(d); setError(''); return d; })
    .catch((err) => setError(err.message));

  useEffect(() => { load(); }, []);

  const running = status?.job.status === 'RUNNING';
  useEffect(() => {
    if (!running) {
      if (wasRunning.current) setRefreshKey((k) => k + 1);
      wasRunning.current = false;
      return undefined;
    }
    wasRunning.current = true;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [running]);

  const handleRetrain = async () => {
    setStarting(true);
    setError('');
    try {
      const { job } = await retrainModel();
      setStatus((s) => ({ ...s, job }));
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  const summary = status?.summary.find((s) => s.item_type === tab);
  const pickRisk = (value) => setRisk((r) => (r === value ? '' : value));

  return (
    <div>
      <div>
        <h1 className="text-lg font-semibold text-text-primary">Inteligencia</h1>
        <p className="mt-1 text-sm text-text-secondary">
          Pronóstico de demanda del modelo de ML y los indicadores de inventario que se derivan de él
        </p>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      {!status && !error && <p className="mt-6 text-sm text-text-secondary">Cargando estado del modelo…</p>}

      {status && (
        <>
          <div className="mt-6">
            <ModelStatus status={status} canRetrain={canRetrain} onRetrain={handleRetrain} starting={starting} />
          </div>

          <div className="mt-6">
            <Tabs
              tabs={[{ value: 'product', label: 'Productos' }, { value: 'material', label: 'Materiales' }]}
              active={tab}
              onChange={(v) => { setTab(v); setRisk(''); }}
            />
          </div>

          {summary ? (
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <SummaryTile label="Con pronóstico" value={Number(summary.total)} tone="text-text-primary" active={!risk} onClick={() => setRisk('')} />
              <SummaryTile label="Riesgo de desabasto" value={Number(summary.stockout)} tone="text-danger" active={risk === 'stockout'} onClick={() => pickRisk('stockout')} />
              <SummaryTile label="Riesgo de sobrestock" value={Number(summary.overstock)} tone="text-info" active={risk === 'overstock'} onClick={() => pickRisk('overstock')} />
              <SummaryTile label="Punto de reorden a revisar" value={Number(summary.reorder)} tone="text-warning" active={risk === 'reorder'} onClick={() => pickRisk('reorder')} />
            </div>
          ) : (
            <Card className="mt-4"><CardBody>
              <p className="text-sm text-text-secondary">Sin indicadores para {tab === 'product' ? 'productos' : 'materiales'} todavía.</p>
            </CardBody></Card>
          )}

          <div className="mt-4">
            <InsightsTab itemType={tab} risk={risk} onRiskChange={setRisk} refreshKey={refreshKey} />
          </div>
        </>
      )}
    </div>
  );
}
