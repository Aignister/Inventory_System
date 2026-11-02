import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Send, PackageCheck, XCircle, Ban, Check } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import { getOrder, getOrderHistory, sendOrder, closePending } from '../api/purchasing';
import { getSuppliers } from '../../materials/api/materials';
import { hasRole } from '../../../lib/session';
import { money, qty, fmtDate, fmtDateTime } from '../../../lib/format';
import { ORIGIN_LABELS } from '../constants';
import { PurchaseFormModal } from '../components/PurchaseFormModal';
import { ReceiveOrderModal, CancelPurchaseModal } from '../components/PurchaseActionModals';
import { PurchaseHistoryPanel } from '../components/PurchaseHistoryPanel';

const STEPS = [
  { key: 'DRAFT', label: 'Borrador' },
  { key: 'ORDERED', label: 'Pedida' },
  { key: 'RECEIVED', label: 'Recibida' },
];

const STEP_INDEX = { DRAFT: 0, ORDERED: 1, PARTIALLY_RECEIVED: 1.5, RECEIVED: 2 };

function Stepper({ status }) {
  const current = STEP_INDEX[status] ?? 0;
  return (
    <ol className="flex items-center">
      {STEPS.map((s, i) => {
        const done = current >= i;
        const partial = status === 'PARTIALLY_RECEIVED' && s.key === 'RECEIVED';
        return (
          <li key={s.key} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-medium ${
                done ? 'border-accent bg-accent text-on-accent' : partial ? 'border-warning text-warning' : 'border-bg-border text-text-secondary'
              }`}>
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className={`text-xs ${done || partial ? 'text-text-primary' : 'text-text-secondary'}`}>
                {partial ? 'Recepción parcial' : s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && <span className={`mx-2 mb-5 h-px flex-1 ${current > i ? 'bg-accent' : 'bg-bg-border'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

const Field = ({ label, children }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <div className="text-sm text-text-primary">{children ?? '—'}</div>
  </div>
);

const NOTICES = {
  DRAFT: 'Es un borrador: todavía no se ha enviado al proveedor y no cuenta como material en camino. Puedes editarla libremente.',
  ORDERED: 'La orden ya se envió al proveedor. El material cuenta como "en camino" en alertas y sugerencias hasta que lo recibas.',
  PARTIALLY_RECEIVED: 'Ya llegó parte del material. Lo pendiente sigue en camino: recíbelo cuando llegue, o ciérralo si el proveedor ya no lo surtirá.',
};

export default function PurchaseOrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [history, setHistory] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [tab, setTab] = useState('lines');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [formState, setFormState] = useState(null);
  const [showReceive, setShowReceive] = useState(false);
  const [showCancel, setShowCancel] = useState(false);

  const canReceive = hasRole('ADMIN', 'MANAGER', 'OPERATOR');
  const canManage = hasRole('ADMIN', 'MANAGER');

  const load = async () => {
    try {
      const [o, h, s] = await Promise.all([getOrder(id), getOrderHistory(id), getSuppliers({ includeInactive: true })]);
      setOrder(o.order);
      setHistory(h.history);
      setSuppliers(s.suppliers);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const run = async (fn, okMessage, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await fn();
      setNotice(okMessage);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const afterAction = async (_order, message) => {
    setShowReceive(false); setShowCancel(false);
    setNotice(message);
    setError('');
    await load();
  };

  if (loading) return <p className="text-sm text-text-secondary">Cargando orden…</p>;
  if (!order) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{error || 'Orden no encontrada'}</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/purchasing')}>Volver</Button>
      </div>
    );
  }

  const st = order.status;
  const late = order.is_late;
  const lateDays = late ? Math.floor((new Date(new Date().toDateString()) - new Date(order.expected_date)) / 86400000) : 0;
  const open = ['ORDERED', 'PARTIALLY_RECEIVED'].includes(st);
  const leadDays = order.received_date
    ? Math.round((new Date(order.received_date) - new Date(order.order_date)) / 86400000)
    : null;

  const LINE_COLUMNS = [
    {
      key: 'material_name', label: 'Material',
      render: (v, l) => (
        <Link to={`/materials/${l.material_id}`} className="text-accent hover:underline">
          <span className="block font-mono text-xs text-text-secondary">{l.sku}</span>{v}
        </Link>
      ),
    },
    { key: 'quantity_ordered', label: 'Pedido', render: (v, l) => `${qty(v)} ${l.unit_of_measure}` },
    { key: 'quantity_received', label: 'Recibido', render: (v) => qty(v) },
    { key: 'quantity_pending', label: 'Pendiente', render: (v) => (Number(v) > 0 && !['CANCELLED', 'DRAFT'].includes(st) ? qty(v) : '—') },
    {
      key: 'unit_cost', label: 'Costo unit.',
      render: (v, l) => {
        const differs = l.agreed_cost != null && Math.abs(Number(l.agreed_cost) - Number(v)) > 1e-9;
        return (
          <span>
            {money(v)}
            {differs && <span className="block text-xs text-warning" title="Costo pactado hoy con el proveedor">pactado {money(l.agreed_cost)}</span>}
          </span>
        );
      },
    },
    { key: 'total_cost', label: 'Importe', render: (v) => money(v) },
  ];

  const tabs = [
    { value: 'lines', label: `Líneas (${order.lines.length})` },
    { value: 'receipts', label: `Recepciones (${order.receipts.length})` },
    { value: 'history', label: `Historial (${history.length})` },
  ];

  return (
    <div>
      <button onClick={() => navigate('/purchasing')} className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary">
        <ArrowLeft className="h-3 w-3" /> Compras
      </button>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-lg font-semibold text-text-primary">{order.order_number}</h1>
            <Badge status={st} />
            {late && <Badge variant="danger" label={`Atrasada ${lateDays} d`} />}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            {order.supplier_name} · {ORIGIN_LABELS[order.origin] || order.origin}
            {order.supplier_reference && <> · Ref. {order.supplier_reference}</>}
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {st === 'DRAFT' && canManage && (
            <Button variant="secondary" onClick={() => setFormState({ mode: 'edit', order })}><Pencil className="h-4 w-4" /> Editar</Button>
          )}
          {st === 'DRAFT' && canManage && (
            <Button
              loading={busy}
              onClick={() => run(() => sendOrder(id), 'Orden enviada al proveedor: el material ya cuenta como en camino',
                '¿Marcar la orden como enviada al proveedor? Ya no podrás editarla.')}
            >
              <Send className="h-4 w-4" /> Enviar al proveedor
            </Button>
          )}
          {open && canReceive && (
            <Button onClick={() => setShowReceive(true)}><PackageCheck className="h-4 w-4" /> {st === 'ORDERED' ? 'Recibir material' : 'Recibir más'}</Button>
          )}
          {st === 'PARTIALLY_RECEIVED' && canManage && (
            <Button
              variant="secondary" loading={busy}
              onClick={() => run(() => closePending(id), 'Pendiente cerrado: la orden quedó con lo recibido',
                '¿Dar por no surtido lo pendiente? La orden queda con lo que ya se recibió y el total se recalcula.')}
            >
              <Ban className="h-4 w-4" /> Cerrar pendiente
            </Button>
          )}
          {['DRAFT', 'ORDERED'].includes(st) && canManage && (
            <Button variant="danger" onClick={() => setShowCancel(true)}><XCircle className="h-4 w-4" /> Cancelar</Button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="mt-4 text-sm text-success">{notice}</p>}

      {st === 'CANCELLED' ? (
        <div className="mt-4 rounded border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-text-primary">
          Orden cancelada el {fmtDate(order.cancelled_at)}. Motivo: {order.cancel_reason}
        </div>
      ) : (
        <Card className="mt-4"><CardBody><Stepper status={st} /></CardBody></Card>
      )}

      {NOTICES[st] && (
        <p className="mt-4 rounded border border-bg-border bg-bg-elevated px-3 py-2 text-xs text-text-secondary">{NOTICES[st]}</p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Proveedor</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Nombre">
                  {order.supplier_name} <span className="text-xs text-text-secondary">{order.supplier_code}</span>
                  {order.supplier_active === false && <span className="ml-1 text-xs text-warning">(desactivado)</span>}
                </Field>
              </div>
              <Field label="Contacto">{order.supplier_contact}</Field>
              <Field label="Teléfono">{order.supplier_phone}</Field>
              <div className="col-span-2"><Field label="Correo">{order.supplier_email}</Field></div>
              <Field label="Entregas a tiempo">
                {order.supplier_on_time_rate != null ? `${Math.round(Number(order.supplier_on_time_rate) * 100)}%` : 'Sin historial'}
              </Field>
              <Field label="Entrega promedio">
                {order.supplier_stats.avg_lead_days != null ? `${order.supplier_stats.avg_lead_days} días` : 'Sin historial'}
              </Field>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Entrega</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Almacén destino">
                  {order.warehouse || 'Se define al recibir'}
                  {order.warehouse && order.warehouse_active === false && <span className="ml-1 text-xs text-warning">(desactivado)</span>}
                </Field>
              </div>
              <Field label="Fecha de orden">{fmtDate(order.order_date)}</Field>
              <Field label="Esperada"><span className={late ? 'text-danger' : ''}>{fmtDate(order.expected_date)}</span></Field>
              <Field label="Recibida">{order.received_date ? fmtDate(order.received_date) : null}</Field>
              <Field label="Tiempo real">{leadDays != null ? `${leadDays} días` : null}</Field>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Importes</p>
            <div className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between text-text-secondary"><span>Subtotal</span><span>{money(order.subtotal)}</span></div>
              <div className="flex justify-between text-text-secondary"><span>IVA ({(Number(order.tax_rate) * 100).toFixed(0)}%)</span><span>{money(order.tax_amount)}</span></div>
              <div className="mt-1 flex justify-between border-t border-bg-border pt-2 text-base font-semibold text-text-primary"><span>Total</span><span>{money(order.total_amount)}</span></div>
            </div>
            <p className="mt-3 text-xs text-text-secondary">Creada por {order.created_by_name || 'Sistema'} · {fmtDateTime(order.created_at)}</p>
          </CardBody>
        </Card>
      </div>

      {order.notes && <p className="mt-4 text-sm text-text-secondary"><b className="text-text-primary">Notas:</b> {order.notes}</p>}

      <div className="mt-6"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>

      <div className="mt-4">
        {tab === 'lines' && <Table columns={LINE_COLUMNS} data={order.lines} keyField="line_id" emptyMsg="Sin líneas" />}

        {tab === 'receipts' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-text-secondary">
              Cada recepción genera entradas de inventario con el costo de la orden.{' '}
              <Link to={`/movements?search=${encodeURIComponent(order.order_number)}`} className="text-accent hover:underline">Ver los movimientos de esta orden</Link>
            </p>
            {order.receipts.length === 0 ? <p className="text-sm text-text-secondary">Aún no hay recepciones.</p> : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {order.receipts.map((r) => (
                  <Card key={r.receipt_id}><CardBody>
                    <p className="font-mono text-sm font-semibold text-text-primary">{r.receipt_number}</p>
                    <p className="text-xs text-text-secondary">
                      {fmtDateTime(r.received_at)} · {r.received_by_name || 'Sistema'} · {r.warehouse}
                      {r.supplier_document && <> · Doc. {r.supplier_document}</>}
                    </p>
                    <ul className="mt-2 flex flex-col gap-0.5 text-sm text-text-primary">
                      {r.items.map((i) => <li key={i.sku}><span className="font-mono text-xs text-text-secondary">{i.sku}</span> {i.material_name} — {qty(i.quantity)} {i.unit_of_measure}</li>)}
                    </ul>
                    {r.notes && <p className="mt-2 text-xs text-text-secondary">{r.notes}</p>}
                  </CardBody></Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'history' && <PurchaseHistoryPanel history={history} />}
      </div>

      <PurchaseFormModal
        state={formState} suppliers={suppliers}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); setNotice('Orden actualizada'); load(); }}
      />
      <ReceiveOrderModal order={order} isOpen={showReceive} onClose={() => setShowReceive(false)} onDone={afterAction} />
      <CancelPurchaseModal order={order} isOpen={showCancel} onClose={() => setShowCancel(false)} onDone={afterAction} />
    </div>
  );
}
