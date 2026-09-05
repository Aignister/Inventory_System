const q = require('../queries/warehouses.queries');

const getWarehouses = async (req, res) => {
  try {
    const warehouses = await q.getAllWarehouses();
    res.json({ warehouses });
  } catch (err) {
    console.error('getWarehouses:', err.message);
    res.status(500).json({ error: 'Error al obtener almacenes' });
  }
};

const getWarehouse = async (req, res) => {
  try {
    const warehouse = await q.getWarehouseById(req.params.id);
    if (!warehouse) return res.status(404).json({ error: 'Almacen no encontrado' });

    const stock = await q.getWarehouseStock(req.params.id);
    res.json({ warehouse: { ...warehouse, stock } });
  } catch (err) {
    console.error('getWarehouse:', err.message);
    res.status(500).json({ error: 'Error al obtener almacen' });
  }
};

const getWarehouseStock = async (req, res) => {
  try {
    const stock = await q.getWarehouseStock(req.params.id);
    res.json({ stock });
  } catch (err) {
    console.error('getWarehouseStock:', err.message);
    res.status(500).json({ error: 'Error al obtener stock del almacen' });
  }
};

const createWarehouse = async (req, res) => {
  try {
    const { code, name, total_capacity_m3 } = req.body;
    if (!code || !name || !total_capacity_m3) {
      return res.status(400).json({
        error: 'Codigo, nombre y capacidad total son requeridos',
      });
    }
    const warehouse = await q.createWarehouse(req.body);
    res.status(201).json({ message: 'Almacen creado', warehouse });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un almacen con ese codigo' });
    }
    console.error('createWarehouse:', err.message);
    res.status(500).json({ error: 'Error al crear almacen' });
  }
};

const updateWarehouse = async (req, res) => {
  try {
    const warehouse = await q.updateWarehouse(req.params.id, req.body);
    if (!warehouse) return res.status(404).json({ error: 'Almacen no encontrado' });
    res.json({ message: 'Almacén actualizado', warehouse });
  } catch (err) {
    console.error('updateWarehouse:', err.message);
    res.status(500).json({ error: 'Error al actualizar almacen' });
  }
};

const updateThresholds = async (req, res) => {
  try {
    const { alert_threshold_pct, critical_threshold_pct } = req.body;
    if (!alert_threshold_pct || !critical_threshold_pct) {
      return res.status(400).json({ error: 'Ambos umbrales son requeridos' });
    }
    if (parseFloat(critical_threshold_pct) <= parseFloat(alert_threshold_pct)) {
      return res.status(400).json({
        error: 'El umbral critico debe ser mayor que el umbral de alerta',
      });
    }
    const warehouse = await q.updateThresholds(req.params.id, req.body);
    if (!warehouse) return res.status(404).json({ error: 'Almacen no encontrado' });
    res.json({ message: 'Umbrales actualizados', warehouse });
  } catch (err) {
    console.error('updateThresholds:', err.message);
    res.status(500).json({ error: 'Error al actualizar umbrales' });
  }
};

module.exports = {
  getWarehouses,
  getWarehouse,
  getWarehouseStock,
  createWarehouse,
  updateWarehouse,
  updateThresholds,
};