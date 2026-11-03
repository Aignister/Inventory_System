import { RefreshCw } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { fmtDate, fmtDateTime, timeAgo } from '../../../lib/format';
import { BASELINE_LABELS, JOB_TRIGGER_LABELS, pct, num } from '../constants';

const Metric = ({ label, value, hint, tone = 'text-text-primary' }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <p className={`text-lg font-semibold ${tone}`}>{value}</p>
    {hint && <p className="text-xs text-text-secondary">{hint}</p>}
  </div>
);

function HorizonCard({ run, live }) {
  const mae = Number(run.mae);
  const base = Number(run.baseline_mae);
  const gain = base > 0 ? (base - mae) / base : null;
  const verdict = gain == null ? null
    : gain >= 0.01 ? { variant: 'success', label: `${pct(gain, 1)} mejor que la referencia` }
    : gain <= -0.01 ? { variant: 'warning', label: `${pct(-gain, 1)} peor que la referencia` }
    : { variant: 'neutral', label: 'Similar a la referencia' };

  return (
    <Card>
      <CardBody>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-text-primary">Pronóstico a {run.horizon_days} días</p>
          {verdict && <Badge variant={verdict.variant} label={verdict.label} />}
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Metric
            label="Error medio (MAE)"
            value={`${num(mae, 2)} uds`}
            hint={`referencia: ${num(base, 2)} (${BASELINE_LABELS[run.baseline] || run.baseline})`}
          />
          <Metric label="Error relativo (WAPE)" value={pct(run.wape, 1)} hint="sobre la demanda total" />
          <Metric
            label="Cobertura del intervalo"
            value={pct(run.coverage_holdout, 1)}
            hint="objetivo 80 %, medida en datos no vistos"
          />
        </div>
        <p className="mt-3 border-t border-bg-border pt-3 text-xs text-text-secondary">
          {live
            ? <>En producción: WAPE {pct(live.wape, 1)} y cobertura {pct(live.coverage, 0)} en {Number(live.n)} pronóstico(s) ya cumplidos (hasta {fmtDate(live.last_period_end)}).</>
            : 'Aún no hay pronósticos de este horizonte cuyo periodo haya terminado; la precisión real se medirá conforme se cumplan.'}
        </p>
      </CardBody>
    </Card>
  );
}

function JobLine({ job }) {
  if (job.status === 'RUNNING') {
    return (
      <p className="flex items-center gap-2 text-xs text-text-secondary">
        <RefreshCw className="h-3 w-3 animate-spin text-accent" />
        Entrenando ({JOB_TRIGGER_LABELS[job.trigger] || job.trigger}) desde {fmtDateTime(job.started_at)}
        {job.log.length > 0 && <span className="truncate font-mono">· {job.log[job.log.length - 1]}</span>}
      </p>
    );
  }
  if (job.status === 'FAILED') {
    return <p role="alert" className="text-xs text-danger">El último entrenamiento falló ({fmtDateTime(job.finished_at)}): {job.error}</p>;
  }
  if (job.status === 'COMPLETED') {
    return <p className="text-xs text-success">Entrenamiento {JOB_TRIGGER_LABELS[job.trigger] || ''} completado {timeAgo(job.finished_at)}</p>;
  }
  if (!job.available) {
    return <p className="text-xs text-warning">El servidor no encontró el entorno de Python del ML; el reentrenamiento no está disponible.</p>;
  }
  return null;
}

export function ModelStatus({ status, canRetrain, onRetrain, starting }) {
  const { runs, live_accuracy: live, job } = status;
  const latest = runs[0];
  const running = job.status === 'RUNNING';

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            {latest ? (
              <>
                <p className="text-sm text-text-primary">
                  Modelo <span className="font-mono">{latest.model_version}</span> · entrenado {timeAgo(latest.completed_at)}
                  <span className="text-text-secondary"> ({fmtDateTime(latest.completed_at)})</span>
                </p>
                <p className="mt-0.5 text-xs text-text-secondary">
                  Datos del {fmtDate(latest.training_data_from)} al {fmtDate(latest.training_data_to)} ·
                  se reentrena cada noche; la precisión se mide simulando pronósticos sobre los últimos 6 meses
                </p>
              </>
            ) : (
              <p className="text-sm text-text-primary">Aún no hay un modelo entrenado.</p>
            )}
            <div className="mt-1"><JobLine job={job} /></div>
          </div>
          {canRetrain && (
            <Button variant="secondary" onClick={onRetrain} loading={starting} disabled={running || !job.available}>
              <RefreshCw className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} /> {running ? 'Entrenando…' : 'Recalcular'}
            </Button>
          )}
        </CardBody>
      </Card>

      {runs.length > 0 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {runs.map((run) => (
            <HorizonCard key={run.run_id} run={run} live={live.find((l) => l.horizon_days === run.horizon_days)} />
          ))}
        </div>
      )}
    </div>
  );
}
