import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, X, EyeOff, FileJson, Sparkles, AlertTriangle, CircleCheck } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import Button from '../../../components/ui/Button';
import { Select } from '../../../components/ui/Input';
import { IconButton } from '../../../components/ui/IconButton';
import { Modal } from '../../../components/ui/Modal';
import { getRecommendations, resolveRecommendation, getAiStatus, generateRecommendations } from '../../alerts/api/alerts';
import { AcceptRecommendationModal } from './AcceptRecommendationModal';
import { hasRole } from '../../../lib/session';
import { fmtDateTime, money, qty, timeAgo } from '../../../lib/format';

const STATUS_OPTIONS = [
  { value: 'PENDING',  label: 'Pendientes' },
  { value: 'ACCEPTED', label: 'Aceptadas' },
  { value: 'REJECTED', label: 'Rechazadas' },
  { value: 'IGNORED',  label: 'Ignoradas' },
  { value: 'EXPIRED',  label: 'Reemplazadas o caducadas' },
];

const REC_TYPE_LABELS = {
  PURCHASE:             'Comprar material',
  PRODUCTION:           'Producir',
  ADJUST_REORDER_POINT: 'Ajustar punto de reorden',
  REDUCE_STOCK:         'Frenar reposición',
};

const PRIORITY = {
  HIGH:   { variant: 'danger',  label: 'Prioridad alta' },
  MEDIUM: { variant: 'warning', label: 'Prioridad media' },
  LOW:    { variant: 'info',    label: 'Prioridad baja' },
};

const POLL_MS = 3000;
const usd = (v) => `$${Number(v || 0).toFixed(3)} USD`;

const actionText = (rec) => {
  const a = rec.action || {};
  switch (rec.rec_type) {
    case 'PURCHASE':
      return `Comprar ${qty(a.quantity)} ${a.unit}${a.supplier_name ? ` a ${a.supplier_name}` : ''}${a.estimated_cost ? ` · ${money(a.estimated_cost)} + IVA` : ''}`;
    case 'PRODUCTION':
      return `Producir ${qty(a.quantity)} ${a.unit}${a.material_shortages?.length ? ` · faltan ${a.material_shortages.length} material(es)` : ''}`;
    case 'ADJUST_REORDER_POINT':
      return `Punto de reorden: ${qty(a.current_reorder_point)} → ${qty(a.new_reorder_point)}`;
    case 'REDUCE_STOCK':
      return `Pausar ${a.pause === 'PRODUCTION' ? 'producción' : 'compras'} · excedente ≈ ${qty(a.excess_quantity)} ${a.unit}${a.excess_value ? ` (${money(a.excess_value)})` : ''}`;
    default:
      return '';
  }
};

function OutcomeText({ outcome }) {
  switch (outcome?.type) {
    case 'PURCHASE_ORDER':
      return <>Orden de compra <Link to={`/purchasing/${outcome.order_id}`} className="font-mono text-accent hover:underline">{outcome.order_number}</Link> creada en borrador ({money(outcome.total_amount)})</>;
    case 'REORDER_POINT':
      return <>Punto de reorden actualizado: {qty(outcome.old)} → {qty(outcome.new)}</>;
    case 'PRODUCTION':
      return outcome.registered
        ? <>Producción de {qty(outcome.quantity)} registrada</>
        : <>Aceptada; la producción se registra desde Movimientos cuando ocurra</>;
    case 'NOTED':
      return <>Decisión registrada</>;
    default:
      return null;
  }
}

function AiStatusCard({ status, canGenerate, onGenerate, starting }) {
  const { config, job, generations, totals } = status;
  const last = generations[0];
  const running = job.status === 'RUNNING';

  return (
    <Card className="mt-4">
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm text-text-primary">
              <Sparkles className="h-4 w-4 text-accent" />
              {config.configured
                ? <>IA generativa conectada · <span className="font-mono text-xs">{config.model}</span></>
                : 'IA generativa sin configurar: las recomendaciones se redactan con texto de plantilla'}
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              El sistema calcula qué hacer y en qué cantidad con el pronóstico de ML; la IA solo redacta la explicación y prioriza.
              {config.configured && ` Gasto estimado: ${usd(totals.month_cost_usd)} este mes, ${usd(totals.cost_usd)} en total.`}
            </p>
          </div>
          {canGenerate && (
            <Button variant="secondary" onClick={onGenerate} loading={starting} disabled={running}>
              <Sparkles className={`h-4 w-4 ${running ? 'animate-pulse' : ''}`} /> {running ? 'Generando…' : 'Generar recomendaciones'}
            </Button>
          )}
        </div>

        {job.status === 'FAILED' && <p role="alert" className="text-xs text-danger">La última generación falló: {job.error}</p>}

        {last && (
          <div className="rounded border border-bg-border bg-bg-elevated/50 px-3 py-2">
            <p className="text-xs text-text-secondary">
              Última generación {timeAgo(last.started_at)} ({fmtDateTime(last.started_at)}) ·{' '}
              {last.mode === 'AI' ? 'redactada por IA' : 'texto de plantilla'} · {last.n_recommendations} recomendación(es)
              {last.mode === 'AI' && ` · ${last.input_tokens + last.output_tokens} tokens · ${usd(last.cost_usd)}`}
            </p>
            {last.summary_text && <p className="mt-1 text-sm text-text-primary">{last.summary_text}</p>}
            {last.error && <p className="mt-1 text-xs text-warning">{last.error}</p>}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function RecommendationsTab() {
  const [recommendations, setRecommendations] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [snapshotFor, setSnapshotFor] = useState(null);
  const [starting, setStarting] = useState(false);
  const [acceptFor, setAcceptFor] = useState(null);
  const [accepted, setAccepted] = useState(null);   // última aceptada, para confirmar qué se hizo
  const wasRunning = useRef(false);

  const canResolve = hasRole('ADMIN', 'MANAGER');

  const loadRecommendations = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getRecommendations(statusFilter);
      setRecommendations(data.recommendations);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadStatus = () => getAiStatus().then(setAiStatus).catch((err) => setError(err.message));

  useEffect(() => { loadStatus(); }, []);
  useEffect(() => { loadRecommendations(); }, [statusFilter]);

  const running = aiStatus?.job.status === 'RUNNING';
  useEffect(() => {
    if (!running) {
      if (wasRunning.current) loadRecommendations();
      wasRunning.current = false;
      return undefined;
    }
    wasRunning.current = true;
    const id = setInterval(loadStatus, POLL_MS);
    return () => clearInterval(id);
  }, [running]);

  const handleGenerate = async () => {
    setStarting(true);
    setError('');
    try {
      const { job } = await generateRecommendations();
      setAiStatus((s) => ({ ...s, job }));
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  const handleAccepted = (rec) => {
    setAcceptFor(null);
    setAccepted(rec);
    loadRecommendations();
    window.dispatchEvent(new Event('alerts:changed'));
  };

  const handleResolve = async (recId, status) => {
    setError('');
    setAccepted(null);
    try {
      await resolveRecommendation(recId, { status });
      loadRecommendations();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      {aiStatus && <AiStatusCard status={aiStatus} canGenerate={canResolve} onGenerate={handleGenerate} starting={starting} />}

      <Card className="mt-4">
        <CardBody>
          <div className="w-60">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {accepted && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded border border-success/30 bg-success/10 px-3 py-2 text-sm text-text-primary">
          <CircleCheck className="h-4 w-4 shrink-0 text-success" />
          <span>Recomendación aceptada: <OutcomeText outcome={accepted.outcome} />.</span>
        </p>
      )}

      {loading ? (
        <p className="mt-4 text-sm text-text-secondary">Cargando…</p>
      ) : recommendations.length === 0 ? (
        <p className="mt-4 text-sm text-text-secondary">
          Sin recomendaciones {statusFilter === 'PENDING' ? 'pendientes' : 'en este estado'}.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {recommendations.map((rec) => {
            const isProduct = !!rec.product_id;
            const unverified = rec.ml_data_snapshot?.unverified_numbers || [];
            const fromAI = rec.ml_data_snapshot?.text_source === 'AI';
            return (
              <Card key={rec.rec_id}>
                <CardBody>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={PRIORITY[rec.priority]?.variant} label={PRIORITY[rec.priority]?.label || rec.priority} />
                        <span className="text-xs font-medium text-text-secondary">{REC_TYPE_LABELS[rec.rec_type] || rec.rec_type}</span>
                        {rec.status !== 'PENDING' && <Badge status={rec.status} />}
                        <span className="text-xs text-text-secondary">· {fromAI ? 'redactada por IA' : 'texto de plantilla'}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-text-primary">{rec.title || REC_TYPE_LABELS[rec.rec_type]}</p>
                      <Link
                        to={`/${isProduct ? 'products' : 'materials'}/${rec.product_id || rec.material_id}?tab=forecast`}
                        className="text-xs text-accent hover:underline"
                      >
                        {isProduct ? `${rec.product_sku} — ${rec.product_name}` : `${rec.material_sku} — ${rec.material_name}`}
                      </Link>
                      {rec.report_text && <p className="mt-2 text-sm text-text-primary">{rec.report_text}</p>}
                      <p className="mt-2 inline-block rounded bg-bg-elevated px-2 py-1 text-xs text-text-primary">
                        Acción calculada: {actionText(rec)}
                      </p>
                      {rec.status === 'ACCEPTED' && rec.outcome && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
                          <CircleCheck className="h-3.5 w-3.5 shrink-0" />
                          <span className="text-text-primary"><OutcomeText outcome={rec.outcome} /></span>
                        </p>
                      )}
                      {unverified.length > 0 && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-warning">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          El texto menciona cifras que no están en los datos del modelo ({unverified.join(', ')}); verifícalas antes de actuar.
                        </p>
                      )}
                      <p className="mt-2 text-xs text-text-secondary">
                        Generada {fmtDateTime(rec.generated_at)} · confianza del pronóstico {(Number(rec.ml_confidence) * 100).toFixed(0)} %
                        {rec.resolved_by_name && ` · atendida por ${rec.resolved_by_name}`}
                        {rec.resolution_notes && !rec.outcome && ` · ${rec.resolution_notes}`}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton onClick={() => setSnapshotFor(rec)} label="Ver datos del modelo">
                        <FileJson className="h-4 w-4" />
                      </IconButton>
                      {canResolve && rec.status === 'PENDING' && (
                        <>
                          <IconButton onClick={() => setAcceptFor(rec)} label="Aceptar y ejecutar">
                            <Check className="h-4 w-4" />
                          </IconButton>
                          <IconButton onClick={() => handleResolve(rec.rec_id, 'REJECTED')} label="Rechazar" danger>
                            <X className="h-4 w-4" />
                          </IconButton>
                          <IconButton onClick={() => handleResolve(rec.rec_id, 'IGNORED')} label="Ignorar">
                            <EyeOff className="h-4 w-4" />
                          </IconButton>
                        </>
                      )}
                    </div>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      <AcceptRecommendationModal rec={acceptFor} onClose={() => setAcceptFor(null)} onAccepted={handleAccepted} />

      <Modal isOpen={!!snapshotFor} onClose={() => setSnapshotFor(null)} title="Datos que recibió la IA" size="lg">
        <pre className="max-h-96 overflow-auto rounded bg-bg-elevated p-3 text-xs text-text-secondary">
          {snapshotFor ? JSON.stringify({ datos: snapshotFor.ml_data_snapshot?.facts, accion: snapshotFor.action }, null, 2) : ''}
        </pre>
      </Modal>
    </div>
  );
}
