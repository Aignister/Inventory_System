const pool = require('../config/db');

const STOCK_LATERALS = `
  LEFT JOIN LATERAL (
    SELECT
      SUM(quantity_on_hand)   AS total_stock,
      SUM(quantity_available) AS total_available,
      SUM(quantity_reserved)  AS total_reserved,
      COUNT(*) FILTER (WHERE quantity_on_hand > 0) AS warehouses_count
    FROM material_stock WHERE material_id = r.material_id
  ) s ON true
  LEFT JOIN LATERAL (
    SELECT
      MAX(moved_at) FILTER (WHERE movement_type = 'ISSUE')   AS last_issue_at,
      MAX(moved_at) FILTER (WHERE movement_type = 'RECEIPT') AS last_receipt_at
    FROM inventory_movements WHERE material_id = r.material_id
  ) m ON true
`;

const STOCK_COLUMNS = `
  COALESCE(s.total_stock, 0)      AS total_stock,
  COALESCE(s.total_available, 0)  AS total_available,
  COALESCE(s.total_reserved, 0)   AS total_reserved,
  COALESCE(s.warehouses_count, 0) AS warehouses_count,
  EXTRACT(DAY FROM NOW() - m.last_issue_at)                             AS days_since_last_issue,
  EXTRACT(DAY FROM NOW() - COALESCE(m.last_issue_at, m.last_receipt_at)) AS days_idle,
  CASE
    WHEN COALESCE(s.total_stock, 0) <= 0 THEN 'OUT_OF_STOCK'
    WHEN COALESCE(s.total_available, 0) <= r.reorder_point THEN 'LOW_STOCK'
    ELSE 'OK'
  END AS stock_status,
  (r.reorder_quantity > 0 AND COALESCE(s.total_stock, 0) > r.reorder_point + 2 * r.reorder_quantity) AS is_overstock
`;

const getAllMaterials = async ({ search, supplierId, status, idleDays, includeInactive = false } = {}) => {
  const conditions = [];
  const params = [];
  let i = 1;

  if (!includeInactive) conditions.push('r.is_active = true');
  if (search) {
    conditions.push(`(r.name ILIKE $${i} OR r.sku ILIKE $${i})`);
    params.push(`%${search}%`);
    i++;
  }
  if (supplierId) {
    conditions.push(`EXISTS (SELECT 1 FROM material_suppliers x WHERE x.material_id = r.material_id AND x.supplier_id = $${i}::uuid)`);
    params.push(supplierId);
    i++;
  }
  if (status === 'OVERSTOCK') {
    conditions.push('(r.reorder_quantity > 0 AND COALESCE(s.total_stock, 0) > r.reorder_point + 2 * r.reorder_quantity)');
  } else if (status === 'OUT_OF_STOCK') {
    conditions.push('COALESCE(s.total_stock, 0) <= 0');
  } else if (status === 'LOW_STOCK') {
    conditions.push('(COALESCE(s.total_stock, 0) > 0 AND COALESCE(s.total_available, 0) <= r.reorder_point)');
  } else if (status === 'OK') {
    conditions.push('(COALESCE(s.total_stock, 0) > 0 AND COALESCE(s.total_available, 0) > r.reorder_point)');
  }
  if (idleDays > 0) {
    conditions.push(`COALESCE(s.total_stock, 0) > 0 AND EXTRACT(DAY FROM NOW() - COALESCE(m.last_issue_at, m.last_receipt_at)) > $${i}`);
    params.push(idleDays);
    i++;
  }

  const result = await pool.query(`
    SELECT
      r.material_id,
      r.sku,
      r.name,
      r.unit_of_measure,
      r.unit_cost,
      r.reorder_point,
      r.reorder_quantity,
      r.lead_time_days,
      r.lead_time_variance,
      r.is_active,
      pref.supplier_id AS preferred_supplier_id,
      pref.name        AS preferred_supplier,
      (SELECT COUNT(*) FROM material_suppliers x WHERE x.material_id = r.material_id) AS suppliers_count,
      ${STOCK_COLUMNS}
    FROM raw_materials r
    ${STOCK_LATERALS}
    LEFT JOIN LATERAL (
      SELECT sp.supplier_id, sp.name
      FROM material_suppliers ms JOIN suppliers sp ON sp.supplier_id = ms.supplier_id
      WHERE ms.material_id = r.material_id AND ms.is_preferred = true
    ) pref ON true
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY r.is_active DESC, r.name
  `, params);
  return result.rows;
};

const getMaterialById = async (material_id) => {
  const result = await pool.query(`
    SELECT r.*, ${STOCK_COLUMNS}
    FROM raw_materials r
    ${STOCK_LATERALS}
    WHERE r.material_id = $1
  `, [material_id]);
  return result.rows[0];
};

const getMaterialStockByWarehouse = async (material_id) => {
  const result = await pool.query(`
    SELECT
      s.stock_id,
      w.warehouse_id,
      w.code,
      w.name AS warehouse,
      s.quantity_on_hand,
      s.quantity_reserved,
      s.quantity_available,
      s.last_updated,
      s.quantity_on_hand * r.volume_m3  AS occupied_volume_m3,
      s.quantity_on_hand * r.unit_cost  AS stock_value
    FROM material_stock s
    JOIN warehouses w     ON w.warehouse_id = s.warehouse_id
    JOIN raw_materials r  ON r.material_id  = s.material_id
    WHERE s.material_id = $1 AND s.quantity_on_hand > 0
    ORDER BY s.quantity_on_hand DESC
  `, [material_id]);
  return result.rows;
};

const getMaterialMovements = async (material_id, { limit = 50 } = {}) => {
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
      u.first_name || ' ' || u.last_name AS moved_by
    FROM inventory_movements m
    JOIN warehouses w ON w.warehouse_id = m.warehouse_id
    LEFT JOIN warehouses wd ON wd.warehouse_id = m.warehouse_dest_id
    LEFT JOIN users u ON u.user_id = m.moved_by
    WHERE m.material_id = $1
    ORDER BY m.moved_at DESC
    LIMIT $2
  `, [material_id, limit]);
  return result.rows;
};

const getMaterialUsage = async (material_id) => {
  const result = await pool.query(`
    SELECT
      b.bom_id,
      b.quantity_required,
      b.unit_of_measure,
      p.product_id,
      p.sku,
      p.name,
      p.is_active
    FROM bill_of_materials b
    JOIN products p ON p.product_id = b.product_id
    WHERE b.material_id = $1
    ORDER BY p.is_active DESC, p.name
  `, [material_id]);
  return result.rows;
};

const getMaterialSuppliers = async (material_id) => {
  const result = await pool.query(`
    SELECT
      s.supplier_id,
      s.code,
      s.name,
      s.contact_name,
      s.email,
      s.phone,
      s.is_active,
      s.quality_score,
      s.on_time_delivery_rate,
      ms.is_preferred,
      ms.unit_cost,
      ms.lead_time_days
    FROM material_suppliers ms
    JOIN suppliers s ON s.supplier_id = ms.supplier_id
    WHERE ms.material_id = $1
    ORDER BY ms.is_preferred DESC, s.name
  `, [material_id]);
  return result.rows;
};

const SUPPLIER_SELECT = `
  SELECT
    s.*,
    (SELECT COUNT(*) FROM material_suppliers ms JOIN raw_materials r ON r.material_id = ms.material_id
      WHERE ms.supplier_id = s.supplier_id AND r.is_active = true) AS materials_count,
    (SELECT COUNT(*) FROM material_suppliers ms JOIN raw_materials r ON r.material_id = ms.material_id
      WHERE ms.supplier_id = s.supplier_id AND ms.is_preferred = true AND r.is_active = true) AS preferred_count,
    -- Qué surte cada proveedor (materiales activos), para mostrarlo sin consultas extra.
    COALESCE((
      SELECT json_agg(json_build_object(
               'material_id', r.material_id, 'sku', r.sku, 'name', r.name, 'unit_of_measure', r.unit_of_measure,
               'is_preferred', ms.is_preferred, 'unit_cost', ms.unit_cost, 'lead_time_days', ms.lead_time_days
             ) ORDER BY ms.is_preferred DESC, r.name)
      FROM material_suppliers ms JOIN raw_materials r ON r.material_id = ms.material_id
      WHERE ms.supplier_id = s.supplier_id AND r.is_active = true
    ), '[]'::json) AS materials
  FROM suppliers s
`;

const getAllSuppliers = async ({ includeInactive = false } = {}) => {
  const result = await pool.query(`
    ${SUPPLIER_SELECT}
    WHERE ($1::boolean OR s.is_active = true)
    ORDER BY s.is_active DESC, s.name
  `, [includeInactive]);
  return result.rows;
};

const getSupplierById = async (supplier_id) => {
  const result = await pool.query(`${SUPPLIER_SELECT} WHERE s.supplier_id = $1`, [supplier_id]);
  return result.rows[0];
};

const getSupplierMaterials = async (supplier_id) => {
  const result = await pool.query(`
    SELECT
      r.material_id, r.sku, r.name, r.unit_of_measure, r.is_active,
      ms.is_preferred, ms.unit_cost, ms.lead_time_days
    FROM material_suppliers ms
    JOIN raw_materials r ON r.material_id = ms.material_id
    WHERE ms.supplier_id = $1
    ORDER BY ms.is_preferred DESC, r.name
  `, [supplier_id]);
  return result.rows;
};

module.exports = {
  getAllMaterials,
  getMaterialById,
  getMaterialStockByWarehouse,
  getMaterialMovements,
  getMaterialUsage,
  getMaterialSuppliers,
  getAllSuppliers,
  getSupplierById,
  getSupplierMaterials,
};
