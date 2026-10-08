import { HistoryTimeline, Pill, Arrow } from '../../../components/shared/HistoryTimeline';
import { money } from '../../../lib/format';

const LABELS = {
  name: 'Nombre',
  description: 'Descripción',
  unit_of_measure: 'Unidad de medida',
  unit_cost: 'Costo unitario',
  reorder_point: 'Punto de reorden',
  reorder_quantity: 'Cantidad de reorden',
  lead_time_days: 'Lead time (días)',
  lead_time_variance: 'Varianza del lead time (días)',
  weight_kg: 'Peso (kg)',
  volume_m3: 'Volumen (m³)',
  is_active: 'Estado',
};

const MONEY_FIELDS = ['unit_cost'];

const FILTERS = [
  { value: 'cost', label: 'Costo', match: (e) => 'unit_cost' in (e.changes || {}) },
  { value: 'supplier', label: 'Proveedores', match: (e) => 'supplier_link' in (e.changes || {}) },
  { value: 'status', label: 'Activación', match: (e) => e.action === 'DEACTIVATE' || e.action === 'REACTIVATE' },
];

const LINK_LABELS = { unit_cost: 'costo', lead_time_days: 'lead time (días)', is_preferred: 'preferido' };

const linkValue = (field, v) => {
  if (v === null || v === undefined) return '—';
  if (field === 'unit_cost') return money(v);
  if (field === 'is_preferred') return v ? 'Sí' : 'No';
  return String(v);
};

function SupplierLinkChange({ change }) {
  const who = <b>{change.supplier_code} — {change.supplier_name}</b>;
  if (change.op === 'added') return <p className="text-sm text-text-primary">Se vinculó el proveedor {who}</p>;
  if (change.op === 'removed') return <p className="text-sm text-text-primary">Se desvinculó el proveedor {who}</p>;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-text-primary">Proveedor {who}:</p>
      {Object.entries(change.fields || {}).map(([field, c]) => (
        <p key={field} className="flex flex-wrap items-center gap-2 pl-3 text-sm text-text-primary">
          <span className="text-text-secondary">{LINK_LABELS[field] || field}:</span>
          <Pill muted>{linkValue(field, c.old)}</Pill><Arrow /><Pill>{linkValue(field, c.new)}</Pill>
        </p>
      ))}
    </div>
  );
}

export function MaterialHistoryPanel({ history }) {
  return (
    <HistoryTimeline
      history={history} labels={LABELS} moneyFields={MONEY_FIELDS} filters={FILTERS}
      renderSpecial={{ supplier_link: (c) => <SupplierLinkChange change={c} /> }}
      createFields={['unit_of_measure', 'unit_cost', 'reorder_point']}
      noun="Material"
    />
  );
}
