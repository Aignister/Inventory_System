import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Check, Truck, PackageCheck, Undo2, XCircle, Ban } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import {
  getOrder, getOrderHistory, getCustomers, confirmOrder, deliverOrder, closePending,
} from '../api/sales';
import { hasRole } from '../../../lib/session';
import { money, qty, fmtDate, fmtDateTime } from '../../../lib/format';
import { REASON_LABELS } from '../../movements/constants';
import { CHANNEL_LABELS } from '../constants';
import { OrderFormModal } from '../components/OrderFormModal';
import { ShipOrderModal, ReturnOrderModal, CancelOrderModal } from '../components/OrderActionModals';
import { OrderHistoryPanel } from '../components/OrderHistoryPanel';

const STEPS = [
  { key: 'DRAFT', label: 'Borrador' },
  { key: 'CONFIRMED', label: 'Confirmada' },
  { key: 'SHIPPED', label: 'Enviada' },
  { key: 'DELIVERED', label: 'Entregada' },
];

const STEP_INDEX = { DRAFT: 0, CONFIRMED: 1, PARTIALLY_SHIPPED: 1.5, SHIPPED: 2, DELIVERED: 3 };

function Stepper({ status }) {
  const current = STEP_INDEX[status] ?? 0;
  return (
    <ol className="flex items-center">
      {STEPS.map((s, i) => {
        const done = current >= i;
        const partial = status === 'PARTIALLY_SHIPPED' && s.key === 'SHIPPED';
        return (
          <li key={s.key} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-medium ${
                done ? 'border-accent bg-accent text-on-accent' : partial ? 'border-warning text-warning' : 'border-bg-border text-text-secondary'
              }`}>
                {done ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className={`text-xs ${done || partial ? 'text-text-primary' : 'text-text-secondary'}`}>
                {partial ? 'Envío parcial' : s.label}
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
  CONFIRMED: 'El stock de esta orden está reservado (no disponible para otras ventas) pero aún no ha salido del almacén. Al enviar, baja la existencia real.',
  PARTIALLY_SHIPPED: 'Parte de la orden ya salió. Lo pendiente sigue reservado: puedes enviarlo después, o cerrarlo si ya no se va a surtir.',
};

export default function SalesOrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [history, setHistory] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [tab, setTab] = useState('lines');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [formState, setFormState] = useState(null);
  const [showShip, setShowShip] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [showCancel, setShowCancel] = useState(false);

  const canSell = hasRole('ADMIN', 'MANAGER', 'OPERATOR');
  const canManage = hasRole('ADMIN', 'MANAGER');

  const load = async () => {
    try {
      const [o, h, c] = await Promise.all([getOrder(id), getOrderHistory(id), getCustomers()]);
      setOrder(o.order);
      setHistory(h.history);
      setCustomers(c.customers);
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
    setShowShip(false); setShowReturn(false); setShowCancel(false);
    setNotice(message);
    setError('');
    await load();
  };

  if (loading) return <p className="text-sm text-text-secondary">Cargando orden…</p>;
  if (!order) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{error || 'Orden no encontrada'}</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/sales')}>Volver</Button>
      </div>
    );
  }

  const st = order.status;
  const late = order.promised_date && new Date(order.promised_date) < new Date(new Date().toDateString()) && ['CONFIRMED', 'PARTIALLY_SHIPPED'].includes(st);
  const hasShipped = order.lines.some((l) => Number(l.quantity_delivered) > 0);
  const returnable = order.lines.some((l) => Number(l.quantity_delivered) - Number(l.quantity_returned) > 0);
  const showAvailability = ['DRAFT', 'CONFIRMED'].includes(st);

  const LINE_COLUMNS = [
    {
      key: 'product_name', label: 'Producto',
      render: (v, l) => (
        <Link to={`/products/${l.product_id}`} className="text-accent hover:underline">
          <span className="block font-mono text-xs text-text-secondary">{l.sku}</span>{v}
        </Link>
      ),
    },
    { key: 'quantity_ordered', label: 'Pedido', render: (v, l) => `${qty(v)} ${l.unit_of_measure}` },
    { key: 'quantity_delivered', label: 'Enviado', render: (v) => qty(v) },
    { key: 'quantity_returned', label: 'Devuelto', render: (v) => (Number(v) > 0 ? <span className="text-warning">{qty(v)}</span> : '—') },
    { key: 'quantity_pending', label: 'Pendiente', render: (v) => (Number(v) > 0 ? qty(v) : '—') },
    ...(showAvailability ? [{
      key: 'available_now', label: 'Disponible ahora',
      render: (v, l) => {
        const need = st === 'DRAFT' ? Number(l.quantity_ordered) : 0; // confirmada: ya está reservado
        return <span className={Number(v) < need ? 'text-warning' : 'text-text-secondary'}>{qty(v)}</span>;
      },
    }] : []),
    { key: 'unit_price', label: 'Precio', render: (v) => money(v) },
    { key: 'discount_pct', label: 'Desc.', render: (v) => (Number(v) > 0 ? `${(Number(v) * 100).toFixed(2)}%` : '—') },
    { key: 'line_total', label: 'Total', render: (v) => money(v) },
  ];

  const tabs = [
    { value: 'lines', label: `Líneas (${order.lines.length})` },
    { value: 'documents', label: `Envíos y devoluciones (${order.shipments.length + order.returns.length})` },
    { value: 'history', label: `Historial (${history.length})` },
  ];

  return (
    <div>
      <button onClick={() => navigate('/sales')} className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary">
        <ArrowLeft className="h-3 w-3" /> Ventas
      </button>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-lg font-semibold text-text-primary">{order.order_number}</h1>
            <Badge status={st} />
            {late && <Badge variant="danger" label="Atrasada" />}
          </div>
          <p className="mt-1 text-sm text-text-secondary">{order.customer_name} · {CHANNEL_LABELS[order.channel] || order.channel}</p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {st === 'DRAFT' && canSell && (
            <Button variant="secondary" onClick={() => setFormState({ mode: 'edit', order })}><Pencil className="h-4 w-4" /> Editar</Button>
          )}
          {st === 'DRAFT' && canManage && (
            <Button loading={busy} onClick={() => run(() => confirmOrder(id), 'Orden confirmada: el stock quedó reservado')}>
              <Check className="h-4 w-4" /> Confirmar y reservar
            </Button>
          )}
          {['CONFIRMED', 'PARTIALLY_SHIPPED'].includes(st) && canSell && (
            <Button onClick={() => setShowShip(true)}><Truck className="h-4 w-4" /> {st === 'CONFIRMED' ? 'Enviar' : 'Enviar más'}</Button>
          )}
          {st === 'PARTIALLY_SHIPPED' && canManage && (
            <Button
              variant="secondary" loading={busy}
              onClick={() => run(() => closePending(id), 'Pendiente cerrado: la orden quedó con lo enviado',
                '¿Dar por no surtido lo pendiente? Se libera su reserva y la orden queda con lo que ya se envió (el total se recalcula).')}
            >
              <Ban className="h-4 w-4" /> Cerrar pendiente
            </Button>
          )}
          {st === 'SHIPPED' && canManage && (
            <Button loading={busy} onClick={() => run(() => deliverOrder(id), 'Orden marcada como entregada')}>
              <PackageCheck className="h-4 w-4" /> Marcar entregada
            </Button>
          )}
          {['PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED'].includes(st) && canManage && hasShipped && returnable && (
            <Button variant="secondary" onClick={() => setShowReturn(true)}><Undo2 className="h-4 w-4" /> Devolución</Button>
          )}
          {['DRAFT', 'CONFIRMED'].includes(st) && canManage && (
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
            <p className="mb-3 text-xs font-medium text-text-secondary">Cliente</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><Field label="Nombre">{order.customer_name} <span className="text-xs text-text-secondary">{order.customer_code}</span></Field></div>
              <Field label="Correo">{order.customer_email}</Field>
              <Field label="Teléfono">{order.customer_phone}</Field>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Entrega</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Almacén">{order.warehouse || 'Sin asignar'}{order.warehouse_active === false && <span className="ml-1 text-xs text-warning">(desactivado)</span>}</Field>
              </div>
              <Field label="Fecha de orden">{fmtDate(order.order_date)}</Field>
              <Field label="Prometida"><span className={late ? 'text-danger' : ''}>{fmtDate(order.promised_date)}</span></Field>
              <Field label="Primer envío">{order.shipped_date ? fmtDate(order.shipped_date) : null}</Field>
              <Field label="Entregada">{order.delivered_date ? fmtDate(order.delivered_date) : null}</Field>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="mb-3 text-xs font-medium text-text-secondary">Importes</p>
            <div className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between text-text-secondary"><span>Subtotal</span><span>{money(order.subtotal)}</span></div>
              {Number(order.discount_amount) > 0 && <div className="flex justify-between text-text-secondary"><span>Descuento</span><span>−{money(order.discount_amount)}</span></div>}
              <div className="flex justify-between text-text-secondary"><span>IVA ({(Number(order.tax_rate) * 100).toFixed(0)}%)</span><span>{money(order.tax_amount)}</span></div>
              <div className="mt-1 flex justify-between border-t border-bg-border pt-2 text-base font-semibold text-text-primary"><span>Total</span><span>{money(order.total_amount)}</span></div>
            </div>
          </CardBody>
        </Card>
      </div>

      {order.notes && <p className="mt-4 text-sm text-text-secondary"><b className="text-text-primary">Notas:</b> {order.notes}</p>}

      <div className="mt-6"><Tabs tabs={tabs} active={tab} onChange={setTab} /></div>

      <div className="mt-4">
        {tab === 'lines' && <Table columns={LINE_COLUMNS} data={order.lines} keyField="line_id" emptyMsg="Sin líneas" />}

        {tab === 'documents' && (
          <div className="flex flex-col gap-6">
            <p className="text-xs text-text-secondary">
              Cada envío y devolución genera movimientos de inventario con su folio.{' '}
              <Link to={`/movements?search=${encodeURIComponent(order.order_number)}`} className="text-accent hover:underline">Ver los movimientos de esta orden</Link>
            </p>

            <div>
              <p className="mb-2 text-sm font-semibold text-text-primary">Envíos</p>
              {order.shipments.length === 0 ? <p className="text-sm text-text-secondary">Aún no hay envíos.</p> : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {order.shipments.map((s) => (
                    <Card key={s.id}><CardBody>
                      <p className="font-mono text-sm font-semibold text-text-primary">{s.number}</p>
                      <p className="text-xs text-text-secondary">{fmtDateTime(s.at)} · {s.by || 'Sistema'}</p>
                      <ul className="mt-2 flex flex-col gap-0.5 text-sm text-text-primary">
                        {s.items.map((i) => <li key={i.sku}><span className="font-mono text-xs text-text-secondary">{i.sku}</span> {i.name} — {qty(i.quantity)} {i.unit}</li>)}
                      </ul>
                      {s.notes && <p className="mt-2 text-xs text-text-secondary">{s.notes}</p>}
                    </CardBody></Card>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="mb-2 text-sm font-semibold text-text-primary">Devoluciones</p>
              {order.returns.length === 0 ? <p className="text-sm text-text-secondary">Sin devoluciones.</p> : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {order.returns.map((r) => (
                    <Card key={r.id}><CardBody>
                      <p className="font-mono text-sm font-semibold text-text-primary">{r.number}</p>
                      <p className="text-xs text-text-secondary">{fmtDateTime(r.at)} · {r.by || 'Sistema'} · {REASON_LABELS[r.reason_code] || r.reason_code}</p>
                      <ul className="mt-2 flex flex-col gap-0.5 text-sm text-text-primary">
                        {r.items.map((i) => <li key={i.sku}><span className="font-mono text-xs text-text-secondary">{i.sku}</span> {i.name} — {qty(i.quantity)} {i.unit}</li>)}
                      </ul>
                      {r.notes && <p className="mt-2 text-xs text-text-secondary">{r.notes}</p>}
                    </CardBody></Card>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'history' && <OrderHistoryPanel history={history} />}
      </div>

      <OrderFormModal
        state={formState} customers={customers}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); setNotice('Orden actualizada'); load(); }}
      />
      <ShipOrderModal order={order} isOpen={showShip} onClose={() => setShowShip(false)} onDone={afterAction} />
      <ReturnOrderModal order={order} isOpen={showReturn} onClose={() => setShowReturn(false)} onDone={afterAction} />
      <CancelOrderModal order={order} isOpen={showCancel} onClose={() => setShowCancel(false)} onDone={afterAction} />
    </div>
  );
}
