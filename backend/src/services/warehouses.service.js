const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { WAREHOUSE_TYPES } = require('../constants/warehouses');
const q = require('../queries/warehouses.queries');

const toNum = (v) => parseFloat(v || 0);

const lockWarehouse = async (client, id) => {
  const r = await client.query(`SELECT * FROM warehouses WHERE warehouse_id = $1::uuid FOR UPDATE`, [id]);
  return r.rows[0];
};

const stockCounts = async (client, id) => {
  const r = await client.query(`
    SELECT
      (SELECT COUNT(*) FROM inventory_stock WHERE warehouse_id = $1::uuid AND quantity_on_hand > 0) AS products,
      (SELECT COUNT(*) FROM material_stock  WHERE warehouse_id = $1::uuid AND quantity_on_hand > 0) AS materials
  `, [id]);
  return { products: parseInt(r.rows[0].products), materials: parseInt(r.rows[0].materials) };
};

const updateWarehouse = async (id, data) => {
  if (!data.name) throw new AppError(400, 'El nombre es requerido');
  if (data.warehouse_type && !WAREHOUSE_TYPES.includes(data.warehouse_type)) {
    throw new AppError(400, `Tipo inválido. Válidos: ${WAREHOUSE_TYPES.join(', ')}`);
  }

  return withTransaction(async (client) => {
    const current = await lockWarehouse(client, id);
    if (!current) return null;

    const total  = data.total_capacity_m3 != null ? toNum(data.total_capacity_m3) : toNum(current.total_capacity_m3);
    const usable = data.usable_capacity_m3 ? toNum(data.usable_capacity_m3) : null;
    const newCapacity = usable ?? total;

    const occ = await client.query(
      `SELECT COALESCE(
         (SELECT SUM(p.volume_m3 * s.quantity_on_hand) FROM inventory_stock s JOIN products p ON p.product_id = s.product_id WHERE s.warehouse_id = $1::uuid), 0)
       + COALESCE(
         (SELECT SUM(r.volume_m3 * s.quantity_on_hand) FROM material_stock s JOIN raw_materials r ON r.material_id = s.material_id WHERE s.warehouse_id = $1::uuid), 0)
       AS occupied`,
      [id]
    );
    const occupied = toNum(occ.rows[0].occupied);
    if (occupied > newCapacity + 1e-9) {
      throw new AppError(409,
        `La capacidad no puede ser menor al volumen ocupado actual (${occupied.toFixed(3)} m³). ` +
        `Transfiere o ajusta el stock antes de reducirla.`);
    }

    const newType = data.warehouse_type || current.warehouse_type;
    if (newType !== current.warehouse_type) {
      const counts = await stockCounts(client, id);
      if (newType === 'RAW_MATERIAL' && counts.products > 0) {
        throw new AppError(409, 'No se puede cambiar a "Materia prima": el almacén contiene productos terminados.');
      }
      if (newType === 'FINISHED_GOODS' && counts.materials > 0) {
        throw new AppError(409, 'No se puede cambiar a "Producto terminado": el almacén contiene materia prima.');
      }
    }

    return q.updateWarehouse(client, id, data);
  });
};

const setWarehouseActive = async (id, isActive) => {
  return withTransaction(async (client) => {
    const current = await lockWarehouse(client, id);
    if (!current) return null;
    if (current.is_active === isActive) {
      throw new AppError(400, isActive ? 'El almacén ya está activo' : 'El almacén ya está desactivado');
    }

    if (!isActive) {
      const counts = await stockCounts(client, id);
      if (counts.products > 0 || counts.materials > 0) {
        throw new AppError(409,
          `No se puede desactivar: el almacén aún tiene stock (${counts.products} producto(s), ${counts.materials} material(es)). ` +
          `Transfiérelo a otro almacén primero.`);
      }

      const orders = await client.query(
        `SELECT COUNT(*) AS n FROM sales_orders WHERE warehouse_id = $1::uuid AND status IN ('DRAFT', 'CONFIRMED')`,
        [id]
      );
      if (parseInt(orders.rows[0].n) > 0) {
        throw new AppError(409, `No se puede desactivar: hay ${orders.rows[0].n} orden(es) de venta abiertas asignadas a este almacén.`);
      }

      await client.query(
        `UPDATE system_alerts SET status = 'RESOLVED', resolved_at = NOW()
         WHERE warehouse_id = $1::uuid AND status IN ('PENDING', 'ACKNOWLEDGED')`,
        [id]
      );
    }

    const r = await client.query(
      `UPDATE warehouses SET is_active = $2, updated_at = NOW() WHERE warehouse_id = $1::uuid RETURNING *`,
      [id, isActive]
    );
    return r.rows[0];
  });
};

module.exports = { updateWarehouse, setWarehouseActive };
