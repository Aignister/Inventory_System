const pool = require('../config/db');

const getAllWarehouses = async () => {
  const result = await pool.query(`
    SELECT
      w.*,
      v.occupied_volume_m3,
      v.occupancy_pct,
      v.status AS occupancy_status
    FROM warehouses w
    LEFT JOIN v_warehouse_occupancy v ON v.warehouse_id = w.warehouse_id
    WHERE w.is_active = true
    ORDER BY w.name
  `);
  return result.rows;
};

const getWarehouseById = async (warehouse_id) => {
  const result = await pool.query(`
    SELECT
      w.*,
      v.occupied_volume_m3,
      v.occupancy_pct,
      v.status AS occupancy_status
    FROM warehouses w
    LEFT JOIN v_warehouse_occupancy v ON v.warehouse_id = w.warehouse_id
    WHERE w.warehouse_id = $1
  `, [warehouse_id]);
  return result.rows[0];
};

const getWarehouseStock = async (warehouse_id) => {
  const result = await pool.query(`
    SELECT
      s.stock_id,
      s.quantity_on_hand,
      s.quantity_reserved,
      s.quantity_available,
      s.last_entry_at,
      s.last_exit_at,
      p.product_id,
      p.sku,
      p.name          AS product_name,
      p.unit_of_measure,
      p.reorder_point,
      p.volume_m3,
      c.name          AS category,
      EXTRACT(DAY FROM NOW() - s.last_exit_at) AS days_since_exit,
      CASE
        WHEN s.quantity_on_hand <= 0           THEN 'OUT_OF_STOCK'
        WHEN s.quantity_on_hand <= p.reorder_point THEN 'LOW_STOCK'
        ELSE 'OK'
      END AS stock_status
    FROM inventory_stock s
    JOIN products p        ON p.product_id    = s.product_id
    JOIN product_categories c ON c.category_id = p.category_id
    WHERE s.warehouse_id = $1
      AND p.is_active = true
    ORDER BY p.name
  `, [warehouse_id]);
  return result.rows;
};

const createWarehouse = async (data) => {
  const {
    code, name, address, city, state, country_code,
    total_capacity_m3, usable_capacity_m3,
    alert_threshold_pct, critical_threshold_pct,
    latitude, longitude,
  } = data;

  const result = await pool.query(`
    INSERT INTO warehouses (
      warehouse_id, code, name, address, city, state, country_code,
      total_capacity_m3, usable_capacity_m3,
      alert_threshold_pct, critical_threshold_pct,
      latitude, longitude
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4, $5, $6,
      $7, $8, $9, $10, $11, $12
    )
    RETURNING *
  `, [
    code, name, address || null, city || null, state || null, country_code || 'MX',
    total_capacity_m3, usable_capacity_m3 || null,
    alert_threshold_pct || 80.00, critical_threshold_pct || 95.00,
    latitude || null, longitude || null,
  ]);
  return result.rows[0];
};

const updateWarehouse = async (warehouse_id, data) => {
  const {
    name, address, city, state,
    total_capacity_m3, usable_capacity_m3,
    alert_threshold_pct, critical_threshold_pct,
  } = data;

  const result = await pool.query(`
    UPDATE warehouses SET
      name                    = $1,
      address                 = $2,
      city                    = $3,
      state                   = $4,
      total_capacity_m3       = $5,
      usable_capacity_m3      = $6,
      alert_threshold_pct     = $7,
      critical_threshold_pct  = $8,
      updated_at              = NOW()
    WHERE warehouse_id = $9
    RETURNING *
  `, [
    name, address || null, city || null, state || null,
    total_capacity_m3, usable_capacity_m3 || null,
    alert_threshold_pct, critical_threshold_pct,
    warehouse_id,
  ]);
  return result.rows[0];
};

const updateThresholds = async (warehouse_id, { alert_threshold_pct, critical_threshold_pct }) => {
  const result = await pool.query(`
    UPDATE warehouses SET
      alert_threshold_pct    = $1,
      critical_threshold_pct = $2,
      updated_at             = NOW()
    WHERE warehouse_id = $3
    RETURNING warehouse_id, code, name, alert_threshold_pct, critical_threshold_pct
  `, [alert_threshold_pct, critical_threshold_pct, warehouse_id]);
  return result.rows[0];
};

module.exports = {
  getAllWarehouses,
  getWarehouseById,
  getWarehouseStock,
  createWarehouse,
  updateWarehouse,
  updateThresholds,
};