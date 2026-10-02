const q = require('../queries/sales.queries');

const getCustomers = async (req, res) => {
  try {
    const customers = await q.getAllCustomers({ search: req.query.search });
    res.json({ customers });
  } catch (err) {
    console.error('getCustomers:', err.message);
    res.status(500).json({ error: 'Error al obtener clientes' });
  }
};

const createCustomer = async (req, res) => {
  try {
    const { code, name } = req.body;
    const missing = [];
    if (!code) missing.push('código');
    if (!name) missing.push('nombre');
    if (missing.length > 0) {
      return res.status(400).json({ error: `Campos requeridos faltantes: ${missing.join(', ')}` });
    }
    const customer = await q.createCustomer(req.body);
    res.status(201).json({ message: 'Cliente creado', customer });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un cliente con ese codigo' });
    }
    console.error('createCustomer:', err.message);
    res.status(500).json({ error: 'Error al crear cliente' });
  }
};

const updateCustomer = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'El nombre es requerido' });

    const customer = await q.updateCustomer(req.params.id, req.body);
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ message: 'Cliente actualizado', customer });
  } catch (err) {
    console.error('updateCustomer:', err.message);
    res.status(500).json({ error: 'Error al actualizar cliente' });
  }
};

const deleteCustomer = async (req, res) => {
  try {
    const customer = await q.deleteCustomer(req.params.id);
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    res.json({ message: `Cliente "${customer.name}" desactivado` });
  } catch (err) {
    console.error('deleteCustomer:', err.message);
    res.status(500).json({ error: 'Error al desactivar cliente' });
  }
};

const getOrders = async (req, res) => {
  try {
    const { status, customer_id, date_from, date_to, limit } = req.query;
    const orders = await q.getAllOrders({
      status, customer_id, date_from, date_to,
      limit: parseInt(limit) || 100,
    });
    res.json({ orders, total: orders.length });
  } catch (err) {
    console.error('getOrders:', err.message);
    res.status(500).json({ error: 'Error al obtener ordenes' });
  }
};

const getOrder = async (req, res) => {
  try {
    const order = await q.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
    res.json({ order });
  } catch (err) {
    console.error('getOrder:', err.message);
    res.status(500).json({ error: 'Error al obtener orden' });
  }
};

const createOrder = async (req, res) => {
  try {
    const { customer_id, lines } = req.body;
    if (!customer_id) {
      return res.status(400).json({ error: 'customer_id es requerido' });
    }
    if (!lines || !Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'La orden debe tener al menos una linea de producto' });
    }
    for (const line of lines) {
      if (!line.product_id || !line.quantity_ordered || !line.unit_price) {
        return res.status(400).json({
          error: 'Cada línea requiere product_id, quantity_ordered y unit_price',
        });
      }
    }
    const order = await q.createOrder(req.body, req.user.user_id);
    res.status(201).json({ message: 'Orden creada', order });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.code === '23505') {
      return res.status(409).json({ error: 'No se puede repetir el mismo producto en más de una línea de la orden' });
    }
    if (err.code === '22003') {
      return res.status(400).json({
        error: 'Un valor numérico excede el máximo permitido (ej. descuento debe estar entre 0 y 99.99%)',
      });
    }
    console.error('createOrder:', err.message);
    res.status(500).json({ error: 'Error al crear orden' });
  }
};

const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: 'El estado es requerido' });
    const order = await q.updateOrderStatus(req.params.id, status);
    if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
    res.json({ message: `Orden actualizada a ${status}`, order });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('updateOrderStatus:', err.message);
    res.status(500).json({ error: 'Error al actualizar estado' });
  }
};

module.exports = {
  getCustomers, createCustomer, updateCustomer, deleteCustomer,
  getOrders, getOrder, createOrder, updateOrderStatus,
};