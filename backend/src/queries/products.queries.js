const pool = require('../config/db');

const getAllCategories = async ({ includeInactive = false } = {}) => {
  const result = await pool.query(`
    SELECT
      c.category_id,
      c.name,
      c.description,
      c.is_active,
      p.name AS parent_name,
      (SELECT COUNT(*) FROM products pr WHERE pr.category_id = c.category_id AND pr.is_active = true) AS products_count
    FROM product_categories c
    LEFT JOIN product_categories p ON p.category_id = c.parent_id
    WHERE ($1::boolean OR c.is_active = true)
    ORDER BY c.is_active DESC, c.name
  `, [includeInactive]);
  return result.rows;
};

const getAllProducts = async ({ search, category_id, status, idleDays, includeInactive = false } = {}) => {
  const conditions = [];
  const params = [];
  let i = 1;

  if (!includeInactive) conditions.push('p.is_active = true');
  if (search) {
    conditions.push(`(p.name ILIKE $${i} OR p.sku ILIKE $${i} OR p.barcode ILIKE $${i})`);
    params.push(`%${search}%`);
    i++;
  }
  if (category_id) {
    conditions.push(`p.category_id = $${i}`);
    params.push(category_id);
    i++;
  }
  if (status === 'OVERSTOCK') {
    conditions.push('v.is_overstock = true');
  } else if (status) {
    conditions.push(`v.stock_status = $${i}`);
    params.push(status);
    i++;
  }
  if (idleDays > 0) {
    conditions.push(`v.total_stock > 0 AND v.days_idle > $${i}`);
    params.push(idleDays);
    i++;
  }

  const result = await pool.query(`
    SELECT
      p.product_id,
      p.sku,
      p.barcode,
      p.name,
      p.category_id,
      p.unit_of_measure,
      p.standard_cost,
      p.list_price,
      p.reorder_point,
      p.reorder_quantity,
      p.lead_time_days,
      p.volume_m3,
      p.weight_kg,
      p.is_active,
      c.name         AS category,
      c.is_active    AS category_active,
      EXISTS (SELECT 1 FROM bill_of_materials b WHERE b.product_id = p.product_id) AS has_bom,
      COALESCE(v.total_stock, 0)     AS total_stock,
      COALESCE(v.total_available, 0) AS total_available,
      v.stock_status,
      COALESCE(v.is_overstock, false) AS is_overstock,
      v.days_since_last_exit,
      v.days_idle
    FROM products p
    JOIN product_categories c ON c.category_id = p.category_id
    LEFT JOIN v_product_stock_summary v ON v.product_id = p.product_id
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY p.is_active DESC, p.name
  `, params);
  return result.rows;
};

const getProductById = async (product_id) => {
  const result = await pool.query(`
    SELECT
      p.*,
      c.name AS category,
      c.is_active AS category_active,
      COALESCE(s.total_stock, 0)      AS total_stock,
      COALESCE(s.total_available, 0)  AS total_available,
      COALESCE(s.total_reserved, 0)   AS total_reserved,
      COALESCE(s.warehouses_count, 0) AS warehouses_count,
      s.days_since_last_exit,
      (p.reorder_quantity > 0 AND COALESCE(s.total_stock, 0) > p.reorder_point + 2 * p.reorder_quantity) AS is_overstock,
      CASE
        WHEN COALESCE(s.total_stock, 0) <= 0 THEN 'OUT_OF_STOCK'
        WHEN COALESCE(s.total_available, 0) <= p.reorder_point THEN 'LOW_STOCK'
        ELSE 'OK'
      END AS stock_status
    FROM products p
    JOIN product_categories c ON c.category_id = p.category_id
    LEFT JOIN LATERAL (
      SELECT
        SUM(quantity_on_hand)   AS total_stock,
        SUM(quantity_available) AS total_available,
        SUM(quantity_reserved)  AS total_reserved,
        COUNT(*) FILTER (WHERE quantity_on_hand > 0) AS warehouses_count,
        EXTRACT(DAY FROM NOW() - MAX(last_exit_at))  AS days_since_last_exit
      FROM inventory_stock WHERE product_id = p.product_id
    ) s ON true
    WHERE p.product_id = $1
  `, [product_id]);
  return result.rows[0];
};

const getProductStockByWarehouse = async (product_id) => {
  const result = await pool.query(`
    SELECT
      s.stock_id,
      w.warehouse_id,
      w.code,
      w.name AS warehouse,
      s.quantity_on_hand,
      s.quantity_reserved,
      s.quantity_available,
      s.last_entry_at,
      s.last_exit_at,
      s.quantity_on_hand * p.volume_m3     AS occupied_volume_m3,
      s.quantity_on_hand * p.standard_cost AS stock_value
    FROM inventory_stock s
    JOIN warehouses w ON w.warehouse_id = s.warehouse_id
    JOIN products p   ON p.product_id   = s.product_id
    WHERE s.product_id = $1 AND s.quantity_on_hand > 0
    ORDER BY s.quantity_on_hand DESC
  `, [product_id]);
  return result.rows;
};

const getProductMovements = async (product_id, { limit = 50 } = {}) => {
  const result = await pool.query(`
    SELECT
      m.movement_id,
      m.movement_type,
      m.reason_code,
      m.quantity,
      m.balance_after,
      m.balance_after_dest,
      m.unit_cost_at_time,
      m.reference_type,
      m.moved_at,
      w.name   AS warehouse,
      wd.name  AS warehouse_dest,
      pc.name  AS category_at_movement,
      u.first_name || ' ' || u.last_name AS moved_by
    FROM inventory_movements m
    JOIN warehouses w ON w.warehouse_id = m.warehouse_id
    LEFT JOIN warehouses wd ON wd.warehouse_id = m.warehouse_dest_id
    LEFT JOIN product_categories pc ON pc.category_id = m.category_id
    LEFT JOIN users u ON u.user_id = m.moved_by
    WHERE m.product_id = $1
    ORDER BY m.moved_at DESC
    LIMIT $2
  `, [product_id, limit]);
  return result.rows;
};

const getProductBOM = async (product_id) => {
  const result = await pool.query(`
    SELECT
      b.bom_id,
      b.quantity_required,
      b.unit_of_measure,
      r.material_id,
      r.sku          AS material_sku,
      r.name         AS material_name,
      r.unit_cost
    FROM bill_of_materials b
    JOIN raw_materials r ON r.material_id = b.material_id
    WHERE b.product_id = $1
    ORDER BY r.name
  `, [product_id]);
  return result.rows;
};

module.exports = {
  getAllCategories,
  getAllProducts,
  getProductById,
  getProductStockByWarehouse,
  getProductMovements,
  getProductBOM,
};
