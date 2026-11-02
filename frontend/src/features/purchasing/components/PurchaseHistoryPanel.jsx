import { HistoryTimeline, Pill, Arrow } from '../../../components/shared/HistoryTimeline';
import Badge from '../../../components/ui/Badge';
import { money, qty, fmtDate } from '../../../lib/format';
import { ORIGIN_LABELS } from '../constants';

const LABELS = {
  supplier: 'Proveedor',
  warehouse: 'Almacén destino',
  origin: 'Origen',
  order_date: 'Fecha de orden',
  expected_date: 'Fecha esperada',
  supplier_reference: 'Referencia del proveedor',
  tax_rate: 'IVA',
  notes: 'Notas',
  total: 'Total',
  lines_count: 'Número de líneas',
};

const FILTERS = [
  { value: 'status', label: 'Estados', match: (e) => 'status' in (e.changes || {}) },
  { value: 'receipts', label: 'Recepciones', match: (e) => 'receipt' in (e.changes || {}) },
  { value: 'edits', label: 'Ediciones', match: (e) => e.action === 'UPDATE' && !('status' in (e.changes || {})) },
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
  receipt: (c) => (
    <div>
      <p className="text-sm text-text-primary">
        Recepción <b className="font-mono">{c.number}</b>
        {c.supplier_document && <span className="ml-2 text-xs text-text-secondary">Documento: {c.supplier_document}</span>}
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
  origin: (c) => <p className="text-sm text-text-primary"><span className="text-text-secondary">Origen:</span> {ORIGIN_LABELS[c.new] || c.new}</p>,
  expected_date: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">Fecha esperada:</span>
      {c.old && <><Pill muted>{fmtDate(c.old)}</Pill><Arrow /></>}<Pill>{c.new ? fmtDate(c.new) : '—'}</Pill>
    </p>
  ),
  tax_rate: (c) => (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
      <span className="text-text-secondary">IVA:</span>
      <Pill muted>{Number(c.old) * 100}%</Pill><Arrow /><Pill>{Number(c.new) * 100}%</Pill>
    </p>
  ),
};

export function PurchaseHistoryPanel({ history }) {
  return (
    <HistoryTimeline
      history={history} labels={LABELS} moneyFields={['total']} filters={FILTERS} renderSpecial={renderers}
      createFields={['supplier', 'warehouse', 'total']} noun="Orden"
    />
  );
}
