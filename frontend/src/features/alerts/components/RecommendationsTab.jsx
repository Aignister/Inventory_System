import { useEffect, useState } from 'react';
import { Check, X, EyeOff, FileJson } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Badge from '../../../components/ui/Badge';
import { Select } from '../../../components/ui/Input';
import { IconButton } from '../../../components/ui/IconButton';
import { Modal } from '../../../components/ui/Modal';
import { getRecommendations, resolveRecommendation } from '../../alerts/api/alerts';
import { hasRole } from '../../../lib/session';

const STATUS_OPTIONS = [
  { value: 'PENDING',  label: 'Pendientes' },
  { value: 'ACCEPTED', label: 'Aceptadas' },
  { value: 'REJECTED', label: 'Rechazadas' },
  { value: 'IGNORED',  label: 'Ignoradas' },
];

export function RecommendationsTab() {
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [snapshotFor, setSnapshotFor] = useState(null);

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

  useEffect(() => {
    loadRecommendations();
  }, [statusFilter]);

  const handleResolve = async (recId, status) => {
    setError('');
    try {
      await resolveRecommendation(recId, { status });
      loadRecommendations();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <Card className="mt-4">
        <CardBody>
          <div className="w-48">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      {loading ? (
        <p className="mt-4 text-sm text-text-secondary">Cargando…</p>
      ) : recommendations.length === 0 ? (
        <p className="mt-4 text-sm text-text-secondary">
          Sin recomendaciones {statusFilter === 'PENDING' ? 'pendientes' : 'en este estado'}.
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {recommendations.map((rec) => (
            <Card key={rec.rec_id}>
              <CardBody>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-text-primary">{rec.rec_type}</span>
                      <Badge status={rec.status} />
                      <span className="text-xs text-text-secondary">
                        {(Number(rec.ml_confidence) * 100).toFixed(0)}% de confianza
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      {rec.product_name ? `${rec.product_sku} — ${rec.product_name}` : `${rec.material_sku} — ${rec.material_name}`}
                      {rec.warehouse_name && ` · ${rec.warehouse_name}`}
                    </p>
                    {rec.report_text && (
                      <p className="mt-2 text-sm text-text-primary">{rec.report_text}</p>
                    )}
                    <p className="mt-2 text-xs text-text-secondary">
                      Generada: {new Date(rec.generated_at).toLocaleString('es-MX')}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton onClick={() => setSnapshotFor(rec)} label="Ver datos ML">
                      <FileJson className="h-4 w-4" />
                    </IconButton>
                    {canResolve && rec.status === 'PENDING' && (
                      <>
                        <IconButton onClick={() => handleResolve(rec.rec_id, 'ACCEPTED')} label="Aceptar">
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
          ))}
        </div>
      )}

      <Modal isOpen={!!snapshotFor} onClose={() => setSnapshotFor(null)} title="Datos del modelo ML" size="lg">
        <pre className="max-h-96 overflow-auto rounded bg-bg-elevated p-3 text-xs text-text-secondary">
          {snapshotFor ? JSON.stringify(snapshotFor.ml_data_snapshot, null, 2) : ''}
        </pre>
      </Modal>
    </div>
  );
}