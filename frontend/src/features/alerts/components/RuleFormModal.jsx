import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { createAlertRule, updateAlertRule } from '../api/alerts';
import { ENTITY_LABELS, ENTITY_PLURALS, SEVERITY_OPTIONS } from '../constants';

const EMPTY_FORM = {
  name: '', description: '', entity_type: 'PRODUCT', scope: 'ALL', entity_id: '',
  metric: 'total_available', operator: '<', threshold_value: '', severity: 'WARNING',
};

export function RuleFormModal({ state, meta, onClose, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const r = state.rule;
      setForm({
        name: r.name, description: r.description || '', entity_type: r.entity_type,
        scope: r.entity_id ? 'ONE' : 'ALL', entity_id: r.entity_id || '',
        metric: r.metric, operator: r.operator, threshold_value: String(Number(r.threshold_value)), severity: r.severity,
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [state]);

  if (!meta) return null;

  const metrics = meta.entities[form.entity_type] || [];
  const targets = meta.targets[form.entity_type] || [];

  const handleChange = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleEntityType = (e) => {
    const entity_type = e.target.value;
    setForm((f) => ({ ...f, entity_type, metric: meta.entities[entity_type][0].value, scope: 'ALL', entity_id: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) { setError('El nombre es requerido'); return; }
    if (form.threshold_value === '' || Number.isNaN(Number(form.threshold_value))) { setError('El valor umbral debe ser un número'); return; }
    if (form.scope === 'ONE' && !form.entity_id) { setError(`Elige el ${ENTITY_LABELS[form.entity_type].toLowerCase()} al que aplica la regla`); return; }

    const payload = {
      name: form.name.trim(), description: form.description || null, entity_type: form.entity_type,
      entity_id: form.scope === 'ONE' ? form.entity_id : null,
      metric: form.metric, operator: form.operator, threshold_value: Number(form.threshold_value), severity: form.severity,
    };

    setSaving(true);
    try {
      if (isEdit) await updateAlertRule(state.rule.rule_id, payload);
      else await createAlertRule(payload);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const metricLabel = metrics.find((m) => m.value === form.metric)?.label || form.metric;

  return (
    <Modal isOpen={!!state} onClose={onClose} title={isEdit ? 'Editar regla de alerta' : 'Nueva regla de alerta'} size="lg">
      <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><Input label="Nombre" required value={form.name} onChange={handleChange('name')} placeholder="Ej. Mesas con poco stock" /></div>
        <div className="col-span-2"><Input label="Descripción (opcional)" value={form.description} onChange={handleChange('description')} placeholder="Se muestra en la alerta" /></div>

        <Select
          label="Aplica a" value={form.entity_type} onChange={handleEntityType}
          options={Object.keys(meta.entities).map((k) => ({ value: k, label: ENTITY_LABELS[k] }))}
        />
        <Select
          label="Alcance" value={form.scope}
          onChange={(e) => setForm((f) => ({ ...f, scope: e.target.value, entity_id: '' }))}
          options={[{ value: 'ALL', label: `Todos los ${ENTITY_PLURALS[form.entity_type]}` }, { value: 'ONE', label: 'Uno en específico' }]}
        />
        {form.scope === 'ONE' && (
          <div className="col-span-2">
            <Select
              label={ENTITY_LABELS[form.entity_type]} required value={form.entity_id} onChange={handleChange('entity_id')}
              options={[{ value: '', label: 'Selecciona…' }, ...targets.map((t) => ({ value: t.id, label: t.label }))]}
            />
          </div>
        )}

        <div className="col-span-2 grid grid-cols-3 gap-4 rounded border border-bg-border p-3">
          <Select label="Cuando…" value={form.metric} onChange={handleChange('metric')} options={metrics} />
          <Select label="sea" value={form.operator} onChange={handleChange('operator')} options={meta.operators.map((o) => ({ value: o, label: o }))} />
          <Input label="Valor" type="number" step="0.01" required value={form.threshold_value} onChange={handleChange('threshold_value')} />
          <p className="col-span-3 text-xs text-text-secondary">
            Se generará una alerta cuando <b className="text-text-primary">{metricLabel}</b> {form.operator} <b className="text-text-primary">{form.threshold_value || '…'}</b>,
            y se resolverá sola cuando deje de cumplirse.
          </p>
        </div>

        <Select label="Severidad" value={form.severity} onChange={handleChange('severity')} options={SEVERITY_OPTIONS} />

        {error && <p role="alert" className="col-span-2 text-xs text-danger">{error}</p>}

        <div className="col-span-2 mt-2">
          <Button type="submit" loading={saving} className="w-full">{isEdit ? 'Guardar cambios' : 'Crear regla'}</Button>
        </div>
      </form>
    </Modal>
  );
}
