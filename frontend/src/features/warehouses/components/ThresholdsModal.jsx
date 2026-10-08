import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { updateThresholds } from '../api/warehouses';

export function ThresholdsModal({ warehouse, onClose, onSaved }) {
  const [form, setForm] = useState({ alert_threshold_pct: '', critical_threshold_pct: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (warehouse) {
      setForm({
        alert_threshold_pct: warehouse.alert_threshold_pct ?? '',
        critical_threshold_pct: warehouse.critical_threshold_pct ?? '',
      });
      setError('');
    }
  }, [warehouse]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const alertPct = parseFloat(form.alert_threshold_pct);
    const criticalPct = parseFloat(form.critical_threshold_pct);
    if (!alertPct || !criticalPct) {
      setError('Ambos umbrales son requeridos');
      return;
    }
    if (criticalPct <= alertPct || criticalPct > 100) {
      setError('El umbral crítico debe ser mayor que el de alerta y no exceder 100');
      return;
    }
    setSaving(true);
    try {
      await updateThresholds(warehouse.warehouse_id, {
        alert_threshold_pct: alertPct,
        critical_threshold_pct: criticalPct,
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={!!warehouse} onClose={onClose} title={warehouse ? `Umbrales — ${warehouse.name}` : ''}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Umbral de alerta (%)" type="number" step="0.01" required
          value={form.alert_threshold_pct} onChange={handleChange('alert_threshold_pct')}
        />
        <Input
          label="Umbral crítico (%)" type="number" step="0.01" required
          value={form.critical_threshold_pct} onChange={handleChange('critical_threshold_pct')}
        />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving} className="mt-2">Guardar umbrales</Button>
      </form>
    </Modal>
  );
}
