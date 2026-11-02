const q = require('../queries/purchasing.queries');
const purchasing = require('../services/purchasing.service');
const { getHistory } = require('../services/audit.service');
const { PURCHASE_STATUSES } = require('../constants/purchasing');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con ese código' });
  if (err.code === '22003') return res.status(400).json({ error: 'Un valor numérico excede el máximo permitido' });
  if (err.code === '23514') return res.status(400).json({ error: 'La operación viola una regla de integridad (cantidades fuera de rango)' });
  if (err.code === '22P02') return res.status(400).json({ error: 'Alguno de los valores enviados no tiene un formato válido' });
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

const getOrders = async (req, res) => {
  try {
    const f = {};
    if (req.query.status) {
      if (!PURCHASE_STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Estado inválido' });
      f.status = req.query.status;
    }
    for (const key of ['supplier_id', 'material_id']) {
      if (req.query[key]) {
        if (!UUID_RE.test(req.query[key])) return res.status(400).json({ error: `${key} no es válido` });
        f[key] = req.query[key];
      }
    }
    for (const key of ['date_from', 'date_to']) {
      if (req.query[key]) {
        if (!DATE_RE.test(req.query[key])) return res.status(400).json({ error: `${key} debe tener formato AAAA-MM-DD` });
        f[key] = req.query[key];
      }
    }
    if (req.query.late === 'true') f.late = true;
    if (req.query.search && req.query.search.trim()) f.search = req.query.search.trim();

    const pageSize = Math.min(Math.max(parseInt(req.query.page_size) || 25, 1), 100);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const result = await q.getOrders(f, { limit: pageSize, offset: (page - 1) * pageSize });
    res.json({ ...result, page, page_size: pageSize });
  } catch (err) {
    handleError(res, err, 'Error al obtener órdenes de compra');
  }
};

const getOrder = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const order = await q.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Orden de compra no encontrada' });
    res.json({ order });
  } catch (err) {
    handleError(res, err, 'Error al obtener la orden de compra');
  }
};

const getOrderHistory = async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    res.json({ history: await getHistory('PURCHASE_ORDER', req.params.id, { limit: 200 }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial de la orden');
  }
};

const getSuggestions = async (req, res) => {
  try {
    res.json({ suggestions: await q.getReorderSuggestions() });
  } catch (err) {
    handleError(res, err, 'Error al calcular las sugerencias de compra');
  }
};

const action = (fn, message, fallback) => async (req, res) => {
  try {
    if (!checkId(req, res)) return;
    const result = await fn(req);
    const order = await q.getOrderById(req.params.id);
    res.json({ message, order, ...(result?.extra || {}) });
  } catch (err) {
    handleError(res, err, fallback);
  }
};

const createOrder = async (req, res) => {
  try {
    const created = await purchasing.createOrder(req.body, req.user.user_id);
    res.status(201).json({ message: 'Orden de compra creada', order: await q.getOrderById(created.order_id) });
  } catch (err) {
    handleError(res, err, 'Error al crear la orden de compra');
  }
};

const updateOrder = action((req) => purchasing.updateOrder(req.params.id, req.body, req.user.user_id), 'Orden actualizada', 'Error al actualizar la orden');
const sendOrder = action((req) => purchasing.sendOrder(req.params.id, req.user.user_id), 'Orden enviada al proveedor', 'Error al enviar la orden');
const receiveOrder = action(async (req) => {
  const r = await purchasing.receiveOrder(req.params.id, req.body, req.user.user_id);
  return { extra: { receipt_number: r.receipt_number } };
}, 'Recepción registrada: el inventario se actualizó', 'Error al registrar la recepción');
const closePending = action((req) => purchasing.closePending(req.params.id, req.user.user_id), 'Pendiente cerrado', 'Error al cerrar lo pendiente');
const cancelOrder = action((req) => purchasing.cancelOrder(req.params.id, req.body.reason, req.user.user_id), 'Orden cancelada', 'Error al cancelar la orden');

module.exports = {
  getOrders, getOrder, getOrderHistory, getSuggestions,
  createOrder, updateOrder, sendOrder, receiveOrder, closePending, cancelOrder,
};
