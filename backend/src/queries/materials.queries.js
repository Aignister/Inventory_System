const pool = require('../config/db');

const getAllMaterials = async ({ search } = {}) => {
  const conditions = ['r.is_active = true'];
  const params = [];

  if (search) {
    conditions.push(`(r.name ILIKE $1 OR r.sku ILIKE $1)`);
    params.push(`%${search}%`);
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
      sup.name AS preferred_supplier,
      COALESCE(SUM(ms.quantity_on_hand), 0)  AS total_stock,
      COALESCE(SUM(ms.quantity_available), 0) AS total_available,
      CASE
        WHEN COALESCE(SUM(ms.quantity_on_hand), 0) <= 0
          THEN 'OUT_OF_STOCK'
        WHEN COALESCE(SUM(ms.quantity_on_hand), 0) <= r.reorder_point
          THEN 'LOW_STOCK'
        ELSE 'OK'
      END AS stock_status
    FROM raw_materials r
    LEFT JOIN material_stock ms ON ms.material_id = r.material_id
    LEFT JOIN material_suppliers msup
      ON msup.material_id = r.material_id AND msup.is_preferred = true
    LEFT JOIN suppliers sup ON sup.supplier_id = msup.supplier_id
    WHERE ${conditions.join(' AND ')}
    GROUP BY r.material_id, sup.name
    ORDER BY r.name
  `, params);
  return result.rows;
};

const getMaterialById = async (material_id) => {
  const result = await pool.query(`
    SELECT r.*,
      COALESCE(SUM(ms.quantity_on_hand), 0)  AS total_stock,
      COALESCE(SUM(ms.quantity_available), 0) AS total_available
    FROM raw_materials r
    LEFT JOIN material_stock ms ON ms.material_id = r.material_id
    WHERE r.material_id = $1
    GROUP BY r.material_id
  `, [material_id]);
  return result.rows[0];
};

const createMaterial = async (data) => {
  const {
    sku, name, description, unit_of_measure,
    unit_cost, reorder_point, reorder_quantity,
    lead_time_days, lead_time_variance,
    weight_kg, volume_m3,
  } = data;

  const result = await pool.query(`
    INSERT INTO raw_materials (
      material_id, sku, name, description, unit_of_measure,
      unit_cost, reorder_point, reorder_quantity,
      lead_time_days, lead_time_variance, weight_kg, volume_m3
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4,
      $5, $6, $7, $8, $9, $10, $11
    )
    RETURNING *
  `, [
    sku, name, description || null, unit_of_measure || 'PZA',
    unit_cost || 0, reorder_point || 0, reorder_quantity || 0,
    lead_time_days || 0, lead_time_variance || 0,
    weight_kg || null, volume_m3 || null,
  ]);
  return result.rows[0];
};

const updateMaterial = async (material_id, data) => {
  const {
    name, description, unit_of_measure, unit_cost,
    reorder_point, reorder_quantity, lead_time_days, lead_time_variance,
    weight_kg, volume_m3,
  } = data;

  const result = await pool.query(`
    UPDATE raw_materials SET
      name               = $1,
      description        = $2,
      unit_of_measure    = COALESCE($3, unit_of_measure),
      unit_cost          = COALESCE($4, unit_cost),
      reorder_point      = COALESCE($5, reorder_point),
      reorder_quantity   = COALESCE($6, reorder_quantity),
      lead_time_days     = COALESCE($7, lead_time_days),
      lead_time_variance = COALESCE($8, lead_time_variance),
      weight_kg          = $9,
      volume_m3          = $10,
      updated_at         = NOW()
    WHERE material_id = $11
    RETURNING *
  `, [
    name, description || null, unit_of_measure ?? null, unit_cost ?? null,
    reorder_point ?? null, reorder_quantity ?? null, lead_time_days ?? null, lead_time_variance ?? null,
    weight_kg ?? null, volume_m3 ?? null,
    material_id,
  ]);
  return result.rows[0];
};

const deleteMaterial = async (material_id) => {
  const result = await pool.query(`
    UPDATE raw_materials
    SET is_active = false, updated_at = NOW()
    WHERE material_id = $1
    RETURNING material_id, name
  `, [material_id]);
  return result.rows[0];
};

const addBOMItem = async ({ product_id, material_id, quantity_required, unit_of_measure }) => {
  const result = await pool.query(`
    INSERT INTO bill_of_materials (
      bom_id, product_id, material_id, quantity_required, unit_of_measure
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4
    )
    ON CONFLICT (product_id, material_id)
    DO UPDATE SET quantity_required = $3, unit_of_measure = $4
    RETURNING *
  `, [product_id, material_id, quantity_required, unit_of_measure]);
  return result.rows[0];
};

const removeBOMItem = async (bom_id) => {
  const result = await pool.query(`
    DELETE FROM bill_of_materials
    WHERE bom_id = $1
    RETURNING bom_id
  `, [bom_id]);
  return result.rows[0];
};

const getAllSuppliers = async () => {
  const result = await pool.query(`
    SELECT
      s.*,
      COUNT(ms.material_id) AS materials_count
    FROM suppliers s
    LEFT JOIN material_suppliers ms ON ms.supplier_id = s.supplier_id
    WHERE s.is_active = true
    GROUP BY s.supplier_id
    ORDER BY s.name
  `);
  return result.rows;
};

const createSupplier = async (data) => {
  const {
    code, name, contact_name, email, phone,
    address, city, state, country_code,
  } = data;

  const result = await pool.query(`
    INSERT INTO suppliers (
      supplier_id, code, name, contact_name, email, phone,
      address, city, state, country_code
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9
    )
    RETURNING *
  `, [
    code, name, contact_name || null, email || null, phone || null,
    address || null, city || null, state || null, country_code || 'MX',
  ]);
  return result.rows[0];
};

const updateSupplier = async (supplier_id, data) => {
  const {
    name, contact_name, email, phone,
    address, city, state, country_code,
    quality_score, on_time_delivery_rate, defect_rate,
  } = data;

  const result = await pool.query(`
    UPDATE suppliers SET
      name                   = $1,
      contact_name           = $2,
      email                  = $3,
      phone                  = $4,
      address                = $5,
      city                   = $6,
      state                  = $7,
      country_code           = COALESCE($8, country_code),
      quality_score          = COALESCE($9, quality_score),
      on_time_delivery_rate  = COALESCE($10, on_time_delivery_rate),
      defect_rate            = COALESCE($11, defect_rate),
      updated_at             = NOW()
    WHERE supplier_id = $12
    RETURNING *
  `, [
    name, contact_name || null, email || null, phone || null,
    address || null, city || null, state || null, country_code || null,
    quality_score ?? null, on_time_delivery_rate ?? null, defect_rate ?? null,
    supplier_id,
  ]);
  return result.rows[0];
};

const deleteSupplier = async (supplier_id) => {
  const result = await pool.query(`
    UPDATE suppliers
    SET is_active = false, updated_at = NOW()
    WHERE supplier_id = $1
    RETURNING supplier_id, name
  `, [supplier_id]);
  return result.rows[0];
};

module.exports = {
  getAllMaterials,
  getMaterialById,
  createMaterial,
  updateMaterial,
  deleteMaterial,
  addBOMItem,
  removeBOMItem,
  getAllSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
};