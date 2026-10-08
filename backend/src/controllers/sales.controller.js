const q = require('../queries/sales.queries');
const sales = require('../services/sales.service');
const customers = require('../services/customers.service');
const { getHistory } = require('../services/audit.service');
const { SALES_STATUSES } = require('../constants/sales');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con ese código' });
  if (err.code === '22003') {
    return res.status(400).json({ error: 'Un valor numérico excede el máximo permitido (ej. descuento entre 0 y 99.99%)' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ error: 'La operación viola una regla de integridad (cantidades fuera de rango o stock insuficiente)' });
  }
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const checkId = (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    res.status(400).json({ error: 'Identificador inválido' });
    return false;
  }
  return true;
};

const getCustomers = async (req, res) => {
  try {
    res.json({ customers: await q.getAllCustomers({ search: req.query.search, includeInactive: req.query.include_inactive === 'true' }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener clientes');
  }
};

const createCustomer = async (req, res) => {
  try {
    const customer = await customers.createCustomer(req.body, req.user.user_id);
    res.status(201).json({ message: 'Cliente creado', customer });
  } catch (err) {
    handleError(res, err, 'Error al crear cliente');
  }
};

const updateCustomer = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const customer = await customers.updateCustomer(req.params.id, req.body, req.user.user_id);
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ message: 'Cliente actualizado', customer });
  } catch (err) {
    handleError(res, err, 'Error al actualizar cliente');
  }
};

const setCustomerStatus = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    const customer = await customers.setCustomerActive(req.params.id, is_active, req.user.user_id);
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ message: is_active ? 'Cliente reactivado' : 'Cliente desactivado', customer });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del cliente');
  }
};

const getOrders = async (req, res) => {
  try {
    const f = {};
    if (req.query.status) {
      if (!SALES_STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Estado inválido' });
      f.status = req.query.status;
    }
    if (req.query.customer_id) {
      if (!UUID_RE.test(req.query.customer_id)) return res.status(400).json({ error: 'customer_id no es válido' });
      f.customer_id = req.query.customer_id;
    }
    for (const key of ['date_from', 'date_to']) {
      if (req.query[key]) {
        if (!DATE_RE.test(req.query[key])) return res.status(400).json({ error: `${key} debe tener formato AAAA-MM-DD` });
        f[key] = req.query[key];
      }
    }
    if (req.query.search && req.query.search.trim()) f.search = req.query.search.trim();

    const pageSize = Math.min(Math.max(parseInt(req.query.page_size) || 25, 1), 100);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const result = await q.getOrders(f, { limit: pageSize, offset: (page - 1) * pageSize });
    res.json({ ...result, page, page_size: pageSize });
  } catch (err) {
    handleError(res, err, 'Error al obtener órdenes');
  }
};

const getOrder = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const order = await q.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
    res.json({ order });
  } catch (err) {
    handleError(res, err, 'Error al obtener orden');
  }
};

const getOrderHistory = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    res.json({ history: await getHistory('SALES_ORDER', req.params.id, { limit: 200 }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial de la orden');
  }
};

const action = (fn, message, fallback) => async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const result = await fn(req);
    const order = await q.getOrderById(req.params.id);
    res.status(result?.created ? 201 : 200).json({ message, order, ...(result?.extra || {}) });
  } catch (err) {
    handleError(res, err, fallback);
  }
};

const createOrder = async (req, res) => {
  try {
    const created = await sales.createOrder(req.body, req.user.user_id);
    res.status(201).json({ message: 'Orden creada', order: await q.getOrderById(created.order_id) });
  } catch (err) {
    handleError(res, err, 'Error al crear orden');
  }
};

const updateOrder = action((req) => sales.updateOrder(req.params.id, req.body, req.user.user_id), 'Orden actualizada', 'Error al actualizar orden');
const confirmOrder = action((req) => sales.confirmOrder(req.params.id, req.user.user_id), 'Orden confirmada: stock reservado', 'Error al confirmar orden');
const shipOrder = action(async (req) => {
  const r = await sales.shipOrder(req.params.id, req.body, req.user.user_id);
  return { extra: { shipment_number: r.shipment_number } };
}, 'Envío registrado', 'Error al registrar el envío');
const closePending = action((req) => sales.closePending(req.params.id, req.user.user_id), 'Pendiente cerrado', 'Error al cerrar lo pendiente');
const deliverOrder = action((req) => sales.deliverOrder(req.params.id, req.user.user_id), 'Orden marcada como entregada', 'Error al marcar la entrega');
const cancelOrder = action((req) => sales.cancelOrder(req.params.id, req.body.reason, req.user.user_id), 'Orden cancelada', 'Error al cancelar orden');
const returnOrder = action(async (req) => {
  const r = await sales.returnOrder(req.params.id, req.body, req.user.user_id);
  return { extra: { return_number: r.return_number } };
}, 'Devolución registrada', 'Error al registrar la devolución');

module.exports = {
  getCustomers, createCustomer, updateCustomer, setCustomerStatus,
  getOrders, getOrder, getOrderHistory,
  createOrder, updateOrder, confirmOrder, shipOrder, closePending, deliverOrder, cancelOrder, returnOrder,
};
