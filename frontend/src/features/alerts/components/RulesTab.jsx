import { useEffect, useState } from 'react';
import { Plus, Pencil, Power } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { IconButton } from '../../../components/ui/IconButton';
import { getAlertRules, getRulesMeta, setAlertRuleStatus } from '../api/alerts';
import { hasRole } from '../../../lib/session';
import { qty } from '../../../lib/format';
import { ALERT_TYPE_LABELS, AUTOMATIC_RULES, ENTITY_LABELS, ENTITY_PLURALS } from '../constants';
import { RuleFormModal } from './RuleFormModal';

export function RulesTab() {
  const [rules, setRules] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [formState, setFormState] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');

  const load = async () => {
    setLoading(true);
    try {
      const [r, m] = await Promise.all([getAlertRules({ includeInactive: true }), getRulesMeta()]);
      setRules(r.rules);
      setMeta(m);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleToggle = async (rule) => {
    const next = !rule.is_active;
    if (!next && !window.confirm(`¿Desactivar la regla "${rule.name}"? Sus alertas abiertas se resolverán.`)) return;
    setError('');
    try {
      await setAlertRuleStatus(rule.rule_id, next);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const metricLabel = (r) => meta?.entities[r.entity_type]?.find((m) => m.value === r.metric)?.label || r.metric;
  const visible = rules.filter((r) => showInactive || r.is_active);

  const columns = [
    {
      key: 'name', label: 'Regla',
      render: (v, r) => (
        <span>{v}{!r.is_active && <span className="ml-2 text-xs text-text-secondary">(inactiva)</span>}
          {r.description && <span className="block text-xs text-text-secondary">{r.description}</span>}
        </span>
      ),
    },
    {
      key: 'entity_type', label: 'Aplica a',
      render: (v, r) => (r.entity_id
        ? <span>{ENTITY_LABELS[v]}: <span className="text-text-secondary">{r.entity_label}</span></span>
        : <span>Todos los {ENTITY_PLURALS[v]}</span>),
    },
    {
      key: 'metric', label: 'Condición',
      render: (_, r) => <span className="whitespace-nowrap">{metricLabel(r)} <b>{r.operator}</b> {qty(r.threshold_value)}</span>,
    },
    { key: 'severity', label: 'Severidad', render: (v) => <Badge status={v} /> },
    { key: 'open_alerts', label: 'Alertas abiertas', render: (v) => (Number(v) > 0 ? <span className="text-warning">{Number(v)}</span> : '—') },
    { key: 'created_by_name', label: 'Creada por' },
    ...(canManage ? [{
      key: 'actions', label: '', className: 'w-24',
      render: (_, r) => (
        <div className="flex items-center gap-1">
          <IconButton onClick={() => setFormState({ mode: 'edit', rule: r })} label="Editar regla"><Pencil className="h-4 w-4" /></IconButton>
          <IconButton onClick={() => handleToggle(r)} label={r.is_active ? 'Desactivar regla' : 'Activar regla'} danger={r.is_active}><Power className="h-4 w-4" /></IconButton>
        </div>
      ),
    }] : []),
  ];

  return (
    <div className="mt-4 flex flex-col gap-6">
      <div>
        <p className="text-sm font-semibold text-text-primary">Reglas automáticas del sistema</p>
        <p className="mt-1 text-xs text-text-secondary">
          Siempre están activas y usan los datos de cada producto, material y almacén (punto de reorden, cantidad de reorden, umbrales del almacén…).
          Para cambiar cuándo se disparan, ajusta esos datos en el catálogo.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {AUTOMATIC_RULES.map((r) => (
            <Card key={r.type}>
              <CardBody>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-text-primary">{ALERT_TYPE_LABELS[r.type]}</p>
                  <Badge status={r.severity} />
                </div>
                <p className="mt-1 text-xs text-text-secondary">{r.text}</p>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-text-primary">Reglas personalizadas</p>
            <p className="mt-1 text-xs text-text-secondary">
              Condiciones propias, para todos los productos, materiales o almacenes, o para uno en específico. Se evalúan con el resto de las alertas.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Mostrar inactivas
            </label>
            {canManage && <Button onClick={() => setFormState({ mode: 'create' })}><Plus className="h-4 w-4" /> Nueva regla</Button>}
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}

        <div className="mt-3">
          <Table columns={columns} data={visible} loading={loading} keyField="rule_id" emptyMsg="Aún no hay reglas personalizadas" />
        </div>
      </div>

      <RuleFormModal state={formState} meta={meta} onClose={() => setFormState(null)} onSaved={() => { setFormState(null); load(); }} />
    </div>
  );
}
