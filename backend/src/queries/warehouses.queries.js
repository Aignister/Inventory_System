const pool = require('../config/db');

const WAREHOUSE_SELECT = `
  SELECT
    w.*,
    COALESCE(v.capacity_m3, COALESCE(w.usable_capacity_m3, w.total_capacity_m3)) AS capacity_m3,
    COALESCE(v.occupied_volume_m3, 0)  AS occupied_volume_m3,
    COALESCE(v.product_volume_m3, 0)   AS product_volume_m3,
    COALESCE(v.material_volume_m3, 0)  AS material_volume_m3,
    COALESCE(v.occupancy_pct, 0)       AS occupancy_pct,
    v.status                           AS occupancy_status,
    (SELECT COUNT(*) FROM inventory_stock s WHERE s.warehouse_id = w.warehouse_id AND s.quantity_on_hand > 0) AS products_count,
    (SELECT COUNT(*) FROM material_stock  s WHERE s.warehouse_id = w.warehouse_id AND s.quantity_on_hand > 0) AS materials_count
  FROM warehouses w
  LEFT JOIN v_warehouse_occupancy v ON v.warehouse_id = w.warehouse_id
`;

const getAllWarehouses = async ({ includeInactive = false } = {}) => {
  const result = await pool.query(`
    ${WAREHOUSE_SELECT}
    WHERE ($1::boolean OR w.is_active = true)
    ORDER BY w.is_active DESC, w.name
  `, [includeInactive]);
  return result.rows;
};

const getWarehouseById = async (warehouse_id) => {
  const result = await pool.query(`${WAREHOUSE_SELECT} WHERE w.warehouse_id = $1`, [warehouse_id]);
  return result.rows[0];
};

const getWarehouseStock = async (warehouse_id) => {
  const [products, materials] = await Promise.all([
    pool.query(`
      SELECT
        s.stock_id,
        p.product_id,
        p.sku,
        p.name            AS product_name,
        p.unit_of_measure,
        p.volume_m3,
        p.standard_cost   AS unit_cost,
        p.is_active,
        c.name            AS category,
        s.quantity_on_hand,
        s.quantity_reserved,
        s.quantity_available,
        s.last_entry_at,
        s.last_exit_at,
        EXTRACT(DAY FROM NOW() - s.last_exit_at) AS days_since_exit,
        s.quantity_on_hand * p.volume_m3         AS occupied_volume_m3,
        s.quantity_on_hand * p.standard_cost     AS stock_value
      FROM inventory_stock s
      JOIN products p           ON p.product_id  = s.product_id
      JOIN product_categories c ON c.category_id = p.category_id
      WHERE s.warehouse_id = $1 AND s.quantity_on_hand > 0
      ORDER BY p.name
    `, [warehouse_id]),
    pool.query(`
      SELECT
        s.stock_id,
        r.material_id,
        r.sku,
        r.name            AS material_name,
        r.unit_of_measure,
        r.volume_m3,
        r.unit_cost,
        r.is_active,
        s.quantity_on_hand,
        s.quantity_reserved,
        s.quantity_available,
        s.quantity_on_hand * r.volume_m3  AS occupied_volume_m3,
        s.quantity_on_hand * r.unit_cost  AS stock_value
      FROM material_stock s
      JOIN raw_materials r ON r.material_id = s.material_id
      WHERE s.warehouse_id = $1 AND s.quantity_on_hand > 0
      ORDER BY r.name
    `, [warehouse_id]),
  ]);
  return { products: products.rows, materials: materials.rows };
};

const createWarehouse = async (data) => {
  const {
    code, name, address, city, state, country_code, warehouse_type,
    total_capacity_m3, usable_capacity_m3,
    alert_threshold_pct, critical_threshold_pct,
    latitude, longitude,
  } = data;

  const result = await pool.query(`
    INSERT INTO warehouses (
      warehouse_id, code, name, address, city, state, country_code, warehouse_type,
      total_capacity_m3, usable_capacity_m3,
      alert_threshold_pct, critical_threshold_pct,
      latitude, longitude
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13
    )
    RETURNING *
  `, [
    code, name, address || null, city || null, state || null, country_code || 'MX', warehouse_type || 'MIXED',
    total_capacity_m3, usable_capacity_m3 || null,
    alert_threshold_pct || 80.00, critical_threshold_pct || 95.00,
    latitude || null, longitude || null,
  ]);
  return result.rows[0];
};

const updateWarehouse = async (client, warehouse_id, data) => {
  const {
    name, address, city, state, country_code, warehouse_type,
    total_capacity_m3, usable_capacity_m3,
    alert_threshold_pct, critical_threshold_pct,
  } = data;

  const result = await client.query(`
    UPDATE warehouses SET
      name                    = $1,
      address                 = $2,
      city                    = $3,
      state                   = $4,
      country_code            = COALESCE($5, country_code),
      warehouse_type          = COALESCE($6, warehouse_type),
      total_capacity_m3       = COALESCE($7, total_capacity_m3),
      usable_capacity_m3      = $8,
      alert_threshold_pct     = COALESCE($9, alert_threshold_pct),
      critical_threshold_pct  = COALESCE($10, critical_threshold_pct),
      updated_at              = NOW()
    WHERE warehouse_id = $11
    RETURNING *
  `, [
    name, address || null, city || null, state || null, country_code || null, warehouse_type || null,
    total_capacity_m3 ?? null, usable_capacity_m3 || null,
    alert_threshold_pct ?? null, critical_threshold_pct ?? null,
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
