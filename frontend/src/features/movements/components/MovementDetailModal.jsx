import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../../components/ui/Modal';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { getMovement } from '../api/movements';
import { REASON_LABELS, REFERENCE_LABELS } from '../constants';
import { money, qty, fmtDateTime } from '../../../lib/format';

const itemOf = (m) => ({
  kind: m.product_id ? 'product' : 'material',
  id: m.product_id || m.material_id,
  sku: m.product_sku || m.material_sku,
  name: m.product_name || m.material_name,
});

const itemLink = (m) => {
  const it = itemOf(m);
  return `/${it.kind === 'product' ? 'products' : 'materials'}/${it.id}`;
};

const Field = ({ label, children }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <div className="text-sm text-text-primary">{children ?? '—'}</div>
  </div>
);

const RELATED_TITLES = {
  TRANSFER: 'Otros ítems de la misma transferencia',
  PRODUCTION: 'Movimientos de la misma producción',
};

const RELATED_COLUMNS = [
  { key: 'movement_type', label: 'Tipo', render: (v) => <Badge status={v} /> },
  {
    key: 'product_name', label: 'Ítem',
    render: (_, r) => (
      <Link className="text-accent hover:underline" to={itemLink(r)}>
        <span className="font-mono text-xs text-text-secondary">{itemOf(r).sku}</span> {itemOf(r).name}
      </Link>
    ),
  },
  { key: 'warehouse', label: 'Almacén', render: (v, r) => (r.warehouse_dest ? `${v} → ${r.warehouse_dest}` : v) },
  { key: 'quantity', label: 'Cantidad', render: (v, r) => `${qty(v)} ${r.unit_of_measure}` },
];

export function MovementDetailModal({ movementId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!movementId) return;
    setData(null);
    setError('');
    getMovement(movementId).then(setData).catch((err) => setError(err.message));
  }, [movementId]);

  const m = data?.movement;
  const it = m ? itemOf(m) : null;

  return (
    <Modal isOpen={!!movementId} onClose={onClose} title="Detalle del movimiento" size="lg">
      {error ? (
        <p role="alert" className="text-sm text-danger">{error}</p>
      ) : !m ? (
        <p className="text-sm text-text-secondary">Cargando…</p>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label="Fecha">{fmtDateTime(m.moved_at)}</Field>
            <Field label="Tipo"><Badge status={m.movement_type} /></Field>
            <Field label="Registrado por">{m.moved_by}</Field>
            <div className="col-span-2 sm:col-span-3">
              <Field label={it.kind === 'product' ? 'Producto' : 'Material'}>
                <Link className="text-accent hover:underline" to={itemLink(m)}>
                  <span className="font-mono text-xs text-text-secondary">{it.sku}</span> {it.name}
                </Link>
                {m.category_at_movement && <span className="ml-2 text-xs text-text-secondary">categoría en ese momento: {m.category_at_movement}</span>}
              </Field>
            </div>
            <Field label="Almacén">{m.warehouse_dest ? `${m.warehouse} → ${m.warehouse_dest}` : m.warehouse}</Field>
            <Field label="Cantidad">{qty(m.quantity)} {m.unit_of_measure}</Field>
            <Field label="Saldo después">
              {m.balance_after == null ? null : m.balance_after_dest != null
                ? `${qty(m.balance_after)} (origen) · ${qty(m.balance_after_dest)} (destino)`
                : qty(m.balance_after)}
            </Field>
            <Field label="Costo unitario">{m.unit_cost_at_time != null ? money(m.unit_cost_at_time) : null}</Field>
            <Field label="Valor">{m.movement_type === 'TRANSFER' ? 'No aplica' : money(m.value)}</Field>
            <Field label="Motivo">{m.reason_code ? REASON_LABELS[m.reason_code] || m.reason_code : null}</Field>
            <Field label="Origen">
              {REFERENCE_LABELS[m.reference_type] || m.reference_type}
              {m.reference_label && <span className="ml-1 font-mono text-xs text-text-secondary">{m.reference_label}</span>}
            </Field>
            <Field label="Folio del documento">{m.document_number}</Field>
            <div className="col-span-2 sm:col-span-3"><Field label="Notas">{m.notes}</Field></div>
          </div>

          {data.related.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-text-secondary">{RELATED_TITLES[m.reference_type] || 'Movimientos relacionados'}</p>
              <Table columns={RELATED_COLUMNS} data={data.related} keyField="movement_id" />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
