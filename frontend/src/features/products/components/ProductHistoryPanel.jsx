import { HistoryTimeline, Pill, Arrow } from '../../../components/shared/HistoryTimeline';
import { qty } from '../../../lib/format';

const LABELS = {
  name: 'Nombre',
  barcode: 'Código de barras',
  category_id: 'Categoría',
  unit_of_measure: 'Unidad de medida',
  standard_cost: 'Costo estándar',
  list_price: 'Precio de lista',
  weight_kg: 'Peso (kg)',
  volume_m3: 'Volumen (m³)',
  reorder_point: 'Punto de reorden',
  reorder_quantity: 'Cantidad de reorden',
  lead_time_days: 'Lead time (días)',
  is_active: 'Estado',
};

const MONEY_FIELDS = ['standard_cost', 'list_price'];

const FILTERS = [
  { value: 'category', label: 'Categoría', match: (e) => 'category_id' in (e.changes || {}) },
  { value: 'price', label: 'Precio y costo', match: (e) => Object.keys(e.changes || {}).some((k) => MONEY_FIELDS.includes(k)) },
  { value: 'bom', label: 'Receta (BOM)', match: (e) => 'bom' in (e.changes || {}) },
  { value: 'status', label: 'Activación', match: (e) => e.action === 'DEACTIVATE' || e.action === 'REACTIVATE' },
];

function BomChange({ change }) {
  const label = `${change.material_sku} — ${change.material_name}`;
  if (change.op === 'added') return <p className="text-sm text-text-primary">Se agregó <b>{label}</b> a la receta: {qty(change.new)} {change.unit} por unidad</p>;
  if (change.op === 'removed') return <p className="text-sm text-text-primary">Se quitó <b>{label}</b> de la receta (era {qty(change.old)} {change.unit})</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      Receta — <b>{label}</b>:
      <Pill muted>{qty(change.old)}</Pill><Arrow /><Pill>{qty(change.new)} {change.unit}</Pill>
    </p>
  );
}

export function ProductHistoryPanel({ history }) {
  return (
    <HistoryTimeline
      history={history} labels={LABELS} moneyFields={MONEY_FIELDS} filters={FILTERS}
      renderSpecial={{ bom: (c) => <BomChange change={c} /> }}
      createFields={['category_id', 'standard_cost', 'list_price', 'unit_of_measure']}
      noun="Producto"
    />
  );
}
