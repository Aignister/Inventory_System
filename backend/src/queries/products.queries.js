const pool = require('../config/db');

const getAllCategories = async () => {
  const result = await pool.query(`
    SELECT
      c.category_id,
      c.name,
      c.description,
      p.name AS parent_name
    FROM product_categories c
    LEFT JOIN product_categories p ON p.category_id = c.parent_id
    ORDER BY c.name
  `);
  return result.rows;
};

const createCategory = async ({ name, description, parent_id }) => {
  const result = await pool.query(`
    INSERT INTO product_categories (category_id, name, description, parent_id)
    VALUES (gen_random_uuid(), $1, $2, $3)
    RETURNING *
  `, [name, description || null, parent_id || null]);
  return result.rows[0];
};

const updateCategory = async (category_id, { name, description, parent_id }) => {
  const result = await pool.query(`
    UPDATE product_categories SET
      name        = $1,
      description = $2,
      parent_id   = $3
    WHERE category_id = $4
    RETURNING *
  `, [name, description || null, parent_id || null, category_id]);
  return result.rows[0];
};

const deleteCategory = async (category_id) => {
  const result = await pool.query(`
    DELETE FROM product_categories
    WHERE category_id = $1
    RETURNING category_id, name
  `, [category_id]);
  return result.rows[0];
};

const getAllProducts = async ({ search, category_id, status } = {}) => {
  const conditions = ['p.is_active = true'];
  const params = [];
  let i = 1;

  if (search) {
    conditions.push(`(p.name ILIKE $${i} OR p.sku ILIKE $${i})`);
    params.push(`%${search}%`);
    i++;
  }
  if (category_id) {
    conditions.push(`p.category_id = $${i}`);
    params.push(category_id);
    i++;
  }
  if (status) {
    conditions.push(`v.stock_status = $${i}`);
    params.push(status);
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
      v.total_stock,
      v.total_available,
      v.stock_status,
      v.days_since_last_exit
    FROM products p
    JOIN product_categories c ON c.category_id = p.category_id
    LEFT JOIN v_product_stock_summary v ON v.product_id = p.product_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.name
  `, params);
  return result.rows;
};

const getProductById = async (product_id) => {
  const result = await pool.query(`
    SELECT
      p.*,
      c.name AS category
    FROM products p
    JOIN product_categories c ON c.category_id = p.category_id
    WHERE p.product_id = $1
  `, [product_id]);
  return result.rows[0];
};

const createProduct = async (data) => {
  const {
    sku, barcode, name, category_id, unit_of_measure,
    standard_cost, list_price, weight_kg, volume_m3,
    reorder_point, reorder_quantity, lead_time_days,
  } = data;

  const result = await pool.query(`
    INSERT INTO products (
      product_id, sku, barcode, name, category_id,
      unit_of_measure, standard_cost, list_price,
      weight_kg, volume_m3, reorder_point,
      reorder_quantity, lead_time_days
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4,
      $5, $6, $7, $8, $9, $10, $11, $12
    )
    RETURNING *
  `, [
    sku, barcode || null, name, category_id,
    unit_of_measure || 'PZA', standard_cost || 0, list_price || 0,
    weight_kg || null, volume_m3 || null,
    reorder_point || 0, reorder_quantity || 0, lead_time_days || 0,
  ]);
  return result.rows[0];
};

const updateProduct = async (product_id, data) => {
  const {
    name, barcode, category_id, unit_of_measure,
    standard_cost, list_price, weight_kg, volume_m3,
    reorder_point, reorder_quantity, lead_time_days,
  } = data;

  const result = await pool.query(`
    UPDATE products SET
      name              = $1,
      barcode           = $2,
      category_id       = $3,
      unit_of_measure   = COALESCE($4, unit_of_measure),
      standard_cost     = COALESCE($5, standard_cost),
      list_price        = COALESCE($6, list_price),
      weight_kg         = $7,
      volume_m3         = $8,
      reorder_point     = COALESCE($9, reorder_point),
      reorder_quantity  = COALESCE($10, reorder_quantity),
      lead_time_days    = COALESCE($11, lead_time_days),
      updated_at        = NOW()
    WHERE product_id = $12
    RETURNING *
  `, [
    name, barcode || null, category_id, unit_of_measure ?? null,
    standard_cost ?? null, list_price ?? null, weight_kg ?? null, volume_m3 ?? null,
    reorder_point ?? null, reorder_quantity ?? null, lead_time_days ?? null,
    product_id,
  ]);
  return result.rows[0];
};

const deleteProduct = async (product_id) => {
  const result = await pool.query(`
    UPDATE products
    SET is_active = false, updated_at = NOW()
    WHERE product_id = $1
    RETURNING product_id, name
  `, [product_id]);
  return result.rows[0];
};

const getProductMovements = async (product_id, { limit = 50 } = {}) => {
  const result = await pool.query(`
    SELECT
      m.movement_id,
      m.movement_type,
      m.quantity,
      m.unit_cost_at_time,
      m.reference_type,
      m.moved_at,
      w.name   AS warehouse,
      pc.name  AS category_at_movement,
      u.first_name || ' ' || u.last_name AS moved_by
    FROM inventory_movements m
    JOIN warehouses w ON w.warehouse_id = m.warehouse_id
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
  createCategory,
  updateCategory,
  deleteCategory,
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductMovements,
  getProductBOM,
};