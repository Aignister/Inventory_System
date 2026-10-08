const q       = require('../queries/warehouses.queries');
const service = require('../services/warehouses.service');
const { WAREHOUSE_TYPES } = require('../constants/warehouses');

const INTEGRITY_MSG = 'Valores inválidos: la capacidad útil no puede exceder la total y los umbrales deben cumplir 0 < alerta < crítico ≤ 100';

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un almacén con ese código' });
  if (err.code === '23514') return res.status(400).json({ error: INTEGRITY_MSG });
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const getWarehouses = async (req, res) => {
  try {
    const warehouses = await q.getAllWarehouses({ includeInactive: req.query.include_inactive === 'true' });
    res.json({ warehouses });
  } catch (err) {
    handleError(res, err, 'Error al obtener almacenes');
  }
};

const getWarehouse = async (req, res) => {
  try {
    const warehouse = await q.getWarehouseById(req.params.id);
    if (!warehouse) return res.status(404).json({ error: 'Almacén no encontrado' });

    const stock = await q.getWarehouseStock(req.params.id);
    res.json({ warehouse, stock });
  } catch (err) {
    handleError(res, err, 'Error al obtener almacén');
  }
};

const getWarehouseStock = async (req, res) => {
  try {
    const stock = await q.getWarehouseStock(req.params.id);
    res.json({ stock });
  } catch (err) {
    handleError(res, err, 'Error al obtener stock del almacén');
  }
};

const createWarehouse = async (req, res) => {
  try {
    const { code, name, total_capacity_m3, warehouse_type } = req.body;
    if (!code || !name || !(parseFloat(total_capacity_m3) > 0)) {
      return res.status(400).json({ error: 'Código, nombre y capacidad total (mayor a 0) son requeridos' });
    }
    if (warehouse_type && !WAREHOUSE_TYPES.includes(warehouse_type)) {
      return res.status(400).json({ error: `Tipo inválido. Válidos: ${WAREHOUSE_TYPES.join(', ')}` });
    }
    const warehouse = await q.createWarehouse(req.body);
    res.status(201).json({ message: 'Almacén creado', warehouse });
  } catch (err) {
    handleError(res, err, 'Error al crear almacén');
  }
};

const updateWarehouse = async (req, res) => {
  try {
    const warehouse = await service.updateWarehouse(req.params.id, req.body);
    if (!warehouse) return res.status(404).json({ error: 'Almacén no encontrado' });
    res.json({ message: 'Almacén actualizado', warehouse });
  } catch (err) {
    handleError(res, err, 'Error al actualizar almacén');
  }
};

const setWarehouseStatus = async (req, res) => {
  try {
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    }
    const warehouse = await service.setWarehouseActive(req.params.id, is_active);
    if (!warehouse) return res.status(404).json({ error: 'Almacén no encontrado' });
    res.json({ message: is_active ? 'Almacén reactivado' : 'Almacén desactivado', warehouse });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del almacén');
  }
};

const updateThresholds = async (req, res) => {
  try {
    const { alert_threshold_pct, critical_threshold_pct } = req.body;
    if (!alert_threshold_pct || !critical_threshold_pct) {
      return res.status(400).json({ error: 'Ambos umbrales son requeridos' });
    }
    if (parseFloat(critical_threshold_pct) <= parseFloat(alert_threshold_pct)) {
      return res.status(400).json({ error: 'El umbral crítico debe ser mayor que el umbral de alerta' });
    }
    const warehouse = await q.updateThresholds(req.params.id, req.body);
    if (!warehouse) return res.status(404).json({ error: 'Almacén no encontrado' });
    res.json({ message: 'Umbrales actualizados', warehouse });
  } catch (err) {
    handleError(res, err, 'Error al actualizar umbrales');
  }
};

module.exports = {
  getWarehouses,
  getWarehouse,
  getWarehouseStock,
  createWarehouse,
  updateWarehouse,
  setWarehouseStatus,
  updateThresholds,
};
