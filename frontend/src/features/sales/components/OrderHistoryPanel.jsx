import { HistoryTimeline, Pill, Arrow } from '../../../components/shared/HistoryTimeline';
import Badge from '../../../components/ui/Badge';
import { money, qty } from '../../../lib/format';
import { REASON_LABELS } from '../../movements/constants';
import { CHANNEL_LABELS } from '../constants';

const LABELS = {
  customer: 'Cliente',
  warehouse: 'Almacén',
  channel: 'Canal',
  order_date: 'Fecha de orden',
  promised_date: 'Fecha prometida',
  shipping_mode: 'Modo de envío',
  tax_rate: 'IVA',
  notes: 'Notas',
  total: 'Total',
  lines_count: 'Número de líneas',
};

const FILTERS = [
  { value: 'status', label: 'Estados', match: (e) => 'status' in (e.changes || {}) },
  { value: 'shipments', label: 'Envíos', match: (e) => 'shipment' in (e.changes || {}) },
  { value: 'returns', label: 'Devoluciones', match: (e) => 'return' in (e.changes || {}) },
  { value: 'edits', label: 'Ediciones', match: (e) => e.action === 'UPDATE' && !('status' in (e.changes || {})) && !('return' in (e.changes || {})) },
];

const Items = ({ items }) => (
  <ul className="mt-1 flex flex-col gap-0.5 pl-3 text-sm text-text-primary">
    {items.map((i) => (
      <li key={i.sku}><span className="font-mono text-xs text-text-secondary">{i.sku}</span> {i.name} — {qty(i.quantity)} {i.unit}</li>
    ))}
  </ul>
);

const renderers = {
  status: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">Estado:</span><Badge status={c.old} /><Arrow /><Badge status={c.new} />
    </p>
  ),
  shipment: (c) => (
    <div>
      <p className="text-sm text-text-primary">Envío <b className="font-mono">{c.number}</b></p>
      <Items items={c.items} />
    </div>
  ),
  return: (c) => (
    <div>
      <p className="text-sm text-text-primary">
        Devolución <b className="font-mono">{c.number}</b>
        <span className="ml-2 text-xs text-text-secondary">{REASON_LABELS[c.reason_code] || c.reason_code}</span>
      </p>
      <Items items={c.items} />
    </div>
  ),
  closed_short: (c) => (
    <div>
      <p className="text-sm text-text-primary">Se dio por no surtido lo pendiente (el total pasó de {money(c.total.old)} a {money(c.total.new)}):</p>
      <Items items={c.items} />
    </div>
  ),
  cancel_reason: (c) => <p className="text-sm text-text-primary"><span className="text-text-secondary">Motivo de cancelación:</span> {c.new}</p>,
  lines_edited: () => <p className="text-sm text-text-primary">Se modificaron las líneas de la orden</p>,
  channel: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">Canal:</span>
      <Pill muted>{CHANNEL_LABELS[c.old] || c.old || '—'}</Pill><Arrow /><Pill>{CHANNEL_LABELS[c.new] || c.new || '—'}</Pill>
    </p>
  ),
  tax_rate: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">IVA:</span>
      <Pill muted>{Number(c.old) * 100}%</Pill><Arrow /><Pill>{Number(c.new) * 100}%</Pill>
    </p>
  ),
};

export function OrderHistoryPanel({ history }) {
  return (
    <HistoryTimeline
      history={history} labels={LABELS} moneyFields={['total']} filters={FILTERS} renderSpecial={renderers}
      createFields={['customer', 'warehouse', 'total']} noun="Orden"
    />
  );
}
