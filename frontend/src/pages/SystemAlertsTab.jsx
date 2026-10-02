import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Select } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import { getAlerts, acknowledgeAlert } from '../api/alerts';

const STATUS_OPTIONS = [
  { value: '',             label: 'Todos los estados' },
  { value: 'PENDING',      label: 'Pendiente' },
  { value: 'ACKNOWLEDGED', label: 'Atendida' },
  { value: 'RESOLVED',     label: 'Resuelta' },
];

const SEVERITY_OPTIONS = [
  { value: '', label: 'Todas las severidades' },
  { value: 'WARNING',  label: 'Alerta' },
  { value: 'CRITICAL', label: 'Crítico' },
];

export function SystemAlertsTab() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');

  const loadAlerts = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAlerts({
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
      });
      setAlerts(data.alerts);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, [statusFilter, severityFilter]);

  const handleAcknowledge = async (alertId) => {
    setError('');
    try {
      await acknowledgeAlert(alertId);
      loadAlerts();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    { key: 'severity', label: 'Severidad', render: (v) => <Badge status={v} /> },
    { key: 'title', label: 'Título' },
    { key: 'warehouse_name', label: 'Almacén', render: (v) => v || '—' },
    {
      key: 'metric_value', label: 'Métrica',
      render: (_, row) => `${Number(row.metric_value).toFixed(1)}% / ${Number(row.threshold_value).toFixed(1)}%`,
    },
    {
      key: 'triggered_at', label: 'Disparada',
      render: (v) => new Date(v).toLocaleString('es-MX'),
    },
    {
      key: 'resolved_at', label: 'Resuelta',
      render: (v) => v ? new Date(v).toLocaleString('es-MX') : '—',
    },
    { key: 'status', label: 'Estado', render: (v) => <Badge status={v} /> },
    {
      key: 'actions', label: '', className: 'w-32',
      render: (_, row) => row.status === 'PENDING' && (
        <Button variant="secondary" size="sm" onClick={() => handleAcknowledge(row.alert_id)}>
          <ShieldCheck className="h-4 w-4" />
          Atender
        </Button>
      ),
    },
  ];

  return (
    <div>
      <p className="mt-4 rounded border border-bg-border bg-bg-elevated px-3 py-2 text-xs text-text-secondary">
        "Atender" solo indica que ya viste la alerta y evita que se repita mientras la
        condición siga activa — el sistema la marca como "Resuelta" automáticamente en
        cuanto el almacén vuelve a estar bajo el umbral.
      </p>

      <Card className="mt-4">
        <CardBody>
          <div className="flex flex-wrap gap-3">
            <div className="w-48">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
            </div>
            <div className="w-48">
              <Select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} options={SEVERITY_OPTIONS} />
            </div>
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={alerts}
          loading={loading}
          keyField="alert_id"
          emptyMsg="No hay alertas registradas"
        />
      </div>
    </div>
  );
}