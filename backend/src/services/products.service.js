const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { diffFields, logChange } = require('./audit.service');

const PRODUCT_FIELDS = [
  { key: 'name' },
  { key: 'barcode' },
  { key: 'category_id' },
  { key: 'unit_of_measure' },
  { key: 'standard_cost',    type: 'number' },
  { key: 'list_price',       type: 'number' },
  { key: 'weight_kg',        type: 'number' },
  { key: 'volume_m3',        type: 'number' },
  { key: 'reorder_point',    type: 'number' },
  { key: 'reorder_quantity', type: 'number' },
  { key: 'lead_time_days',   type: 'number' },
  { key: 'is_active',        type: 'bool' },
];

const EDITABLE = PRODUCT_FIELDS.map((f) => f.key).filter((k) => k !== 'is_active');
const NULLABLE = ['barcode', 'weight_kg'];

const validateProduct = (p) => {
  if (!p.name || !String(p.name).trim()) throw new AppError(400, 'El nombre es requerido');
  if (!p.category_id) throw new AppError(400, 'La categoría es requerida');

  const volume = Number(p.volume_m3);
  if (!(volume > 0) || volume >= 100) throw new AppError(400, 'El volumen (m³) es requerido y debe ser mayor a 0 y menor a 100');

  for (const [key, label] of [['standard_cost', 'El costo estándar'], ['list_price', 'El precio de lista']]) {
    if (!(Number(p[key]) >= 0)) throw new AppError(400, `${label} no puede ser negativo`);
  }
  for (const [key, label] of [['reorder_point', 'El punto de reorden'], ['reorder_quantity', 'La cantidad de reorden'], ['lead_time_days', 'El lead time']]) {
    if (!(Number(p[key]) >= 0) || !Number.isInteger(Number(p[key]))) throw new AppError(400, `${label} debe ser un entero mayor o igual a 0`);
  }
  if (p.weight_kg != null && p.weight_kg !== '' && !(Number(p.weight_kg) >= 0)) throw new AppError(400, 'El peso no puede ser negativo');
};

const assertCategoryActive = async (client, categoryId) => {
  const r = await client.query(`SELECT name, is_active FROM product_categories WHERE category_id = $1::uuid`, [categoryId]);
  if (!r.rows[0]) throw new AppError(400, 'La categoría especificada no existe');
  if (!r.rows[0].is_active) throw new AppError(400, `La categoría "${r.rows[0].name}" está desactivada; elige otra`);
  return r.rows[0];
};

const withCategoryLabels = async (client, changes) => {
  if (!changes.category_id) return changes;
  const ids = [changes.category_id.old, changes.category_id.new].filter(Boolean);
  const r = await client.query(`SELECT category_id, name FROM product_categories WHERE category_id = ANY($1::uuid[])`, [ids]);
  const names = Object.fromEntries(r.rows.map((x) => [x.category_id, x.name]));
  return {
    ...changes,
    category_id: {
      ...changes.category_id,
      old_label: names[changes.category_id.old] ?? null,
      new_label: names[changes.category_id.new] ?? null,
    },
  };
};

const createProduct = async (data, userId) => {
  if (!data.sku || !String(data.sku).trim()) throw new AppError(400, 'El SKU es requerido');
  const p = {
    ...data,
    standard_cost: data.standard_cost ?? 0, list_price: data.list_price ?? 0,
    reorder_point: data.reorder_point ?? 0, reorder_quantity: data.reorder_quantity ?? 0, lead_time_days: data.lead_time_days ?? 0,
  };
  validateProduct(p);

  return withTransaction(async (client) => {
    await assertCategoryActive(client, p.category_id);

    const r = await client.query(`
      INSERT INTO products (
        product_id, sku, barcode, name, category_id, unit_of_measure,
        standard_cost, list_price, weight_kg, volume_m3,
        reorder_point, reorder_quantity, lead_time_days
      ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *
    `, [
      String(p.sku).trim(), p.barcode || null, String(p.name).trim(), p.category_id, p.unit_of_measure || 'PZA',
      p.standard_cost, p.list_price, p.weight_kg ?? null, p.volume_m3,
      p.reorder_point, p.reorder_quantity, p.lead_time_days,
    ]);
    const product = r.rows[0];

    const initial = diffFields({}, product, PRODUCT_FIELDS.filter((f) => f.key !== 'is_active'));
    await logChange(client, {
      entityType: 'PRODUCT', entityId: product.product_id, entityLabel: `${product.sku} — ${product.name}`,
      action: 'CREATE', changes: await withCategoryLabels(client, initial), userId,
    });
    return product;
  });
};

const updateProduct = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM products WHERE product_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const key of EDITABLE) {
      if (data[key] === undefined) continue;
      merged[key] = NULLABLE.includes(key) && (data[key] === '' || data[key] === null) ? null : data[key];
    }
    validateProduct(merged);
    if (merged.category_id !== before.category_id) await assertCategoryActive(client, merged.category_id);

    const r = await client.query(`
      UPDATE products SET
        name = $1, barcode = $2, category_id = $3, unit_of_measure = $4,
        standard_cost = $5, list_price = $6, weight_kg = $7, volume_m3 = $8,
        reorder_point = $9, reorder_quantity = $10, lead_time_days = $11,
        updated_at = NOW()
      WHERE product_id = $12::uuid
      RETURNING *
    `, [
      String(merged.name).trim(), merged.barcode || null, merged.category_id, merged.unit_of_measure || 'PZA',
      merged.standard_cost, merged.list_price, merged.weight_kg, merged.volume_m3,
      merged.reorder_point, merged.reorder_quantity, merged.lead_time_days, id,
    ]);
    const after = r.rows[0];

    const changes = diffFields(before, after, PRODUCT_FIELDS.filter((f) => f.key !== 'is_active'));
    if (Object.keys(changes).length > 0) {
      await logChange(client, {
        entityType: 'PRODUCT', entityId: id, entityLabel: `${after.sku} — ${after.name}`,
        action: 'UPDATE', changes: await withCategoryLabels(client, changes), userId,
      });
    }
    return after;
  });
};

const setProductActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM products WHERE product_id = $1::uuid FOR UPDATE`, [id]);
    const product = cur.rows[0];
    if (!product) return null;
    if (product.is_active === isActive) {
      throw new AppError(400, isActive ? 'El producto ya está activo' : 'El producto ya está desactivado');
    }

    if (isActive) {
      await assertCategoryActive(client, product.category_id);
    } else {
      const stock = await client.query(
        `SELECT COUNT(*) FILTER (WHERE quantity_on_hand > 0) AS warehouses, COALESCE(SUM(quantity_on_hand), 0) AS total
         FROM inventory_stock WHERE product_id = $1::uuid`, [id]);
      if (Number(stock.rows[0].total) > 0) {
        throw new AppError(409,
          `No se puede desactivar: aún hay ${Number(stock.rows[0].total)} ${product.unit_of_measure} en ${stock.rows[0].warehouses} almacén(es). ` +
          `Dalo de baja con un ajuste o transfiérelo primero.`);
      }
      const orders = await client.query(`
        SELECT COUNT(DISTINCT o.order_id) AS n
        FROM sales_order_lines l JOIN sales_orders o ON o.order_id = l.order_id
        WHERE l.product_id = $1::uuid AND o.status IN ('DRAFT', 'CONFIRMED')`, [id]);
      if (Number(orders.rows[0].n) > 0) {
        throw new AppError(409, `No se puede desactivar: el producto está en ${orders.rows[0].n} orden(es) de venta abiertas.`);
      }
    }

    const r = await client.query(
      `UPDATE products SET is_active = $2, updated_at = NOW() WHERE product_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'PRODUCT', entityId: id, entityLabel: `${product.sku} — ${product.name}`,
      action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

const addBomItem = async ({ product_id, material_id, quantity_required }, userId) => {
  const qty = Number(quantity_required);
  if (!(qty > 0)) throw new AppError(400, 'La cantidad requerida debe ser mayor a 0');

  return withTransaction(async (client) => {
    const prod = await client.query(`SELECT sku, name FROM products WHERE product_id = $1::uuid FOR UPDATE`, [product_id]);
    if (!prod.rows[0]) throw new AppError(400, 'El producto especificado no existe');
    const mat = await client.query(
      `SELECT sku, name, unit_of_measure, is_active FROM raw_materials WHERE material_id = $1::uuid`, [material_id]);
    const material = mat.rows[0];
    if (!material) throw new AppError(400, 'El material especificado no existe');
    if (!material.is_active) throw new AppError(400, 'El material está desactivado');

    const existing = await client.query(
      `SELECT quantity_required FROM bill_of_materials WHERE product_id = $1::uuid AND material_id = $2::uuid`,
      [product_id, material_id]);
    const oldQty = existing.rows[0] ? Number(existing.rows[0].quantity_required) : null;

    const r = await client.query(`
      INSERT INTO bill_of_materials (bom_id, product_id, material_id, quantity_required, unit_of_measure)
      VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3, $4)
      ON CONFLICT (product_id, material_id)
      DO UPDATE SET quantity_required = EXCLUDED.quantity_required, unit_of_measure = EXCLUDED.unit_of_measure
      RETURNING *
    `, [product_id, material_id, qty, material.unit_of_measure]);

    if (oldQty !== qty) {
      await logChange(client, {
        entityType: 'PRODUCT', entityId: product_id, entityLabel: `${prod.rows[0].sku} — ${prod.rows[0].name}`,
        action: 'UPDATE', userId,
        changes: {
          bom: {
            op: oldQty === null ? 'added' : 'changed',
            material_sku: material.sku, material_name: material.name, unit: material.unit_of_measure,
            old: oldQty, new: qty,
          },
        },
      });
    }
    return r.rows[0];
  });
};

const removeBomItem = async (bomId, userId) => {
  return withTransaction(async (client) => {
    const r = await client.query(`
      SELECT b.bom_id, b.product_id, b.quantity_required, b.unit_of_measure,
             r.sku AS material_sku, r.name AS material_name, p.sku, p.name
      FROM bill_of_materials b
      JOIN raw_materials r ON r.material_id = b.material_id
      JOIN products p ON p.product_id = b.product_id
      WHERE b.bom_id = $1::uuid FOR UPDATE OF b
    `, [bomId]);
    const item = r.rows[0];
    if (!item) return null;

    await client.query(`DELETE FROM bill_of_materials WHERE bom_id = $1::uuid`, [bomId]);
    await logChange(client, {
      entityType: 'PRODUCT', entityId: item.product_id, entityLabel: `${item.sku} — ${item.name}`,
      action: 'UPDATE', userId,
      changes: {
        bom: {
          op: 'removed', material_sku: item.material_sku, material_name: item.material_name,
          unit: item.unit_of_measure, old: Number(item.quantity_required), new: null,
        },
      },
    });
    return item;
  });
};

const createCategory = async ({ name, description }, userId) => {
  if (!name || !String(name).trim()) throw new AppError(400, 'El nombre es requerido');
  return withTransaction(async (client) => {
    const r = await client.query(
      `INSERT INTO product_categories (category_id, name, description) VALUES (gen_random_uuid(), $1, $2) RETURNING *`,
      [String(name).trim(), description || null]);
    const category = r.rows[0];
    await logChange(client, {
      entityType: 'CATEGORY', entityId: category.category_id, entityLabel: category.name, action: 'CREATE',
      changes: { name: { old: null, new: category.name } }, userId,
    });
    return category;
  });
};

const updateCategory = async (id, { name, description }, userId) => {
  if (!name || !String(name).trim()) throw new AppError(400, 'El nombre es requerido');
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM product_categories WHERE category_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const r = await client.query(
      `UPDATE product_categories SET name = $1, description = $2 WHERE category_id = $3::uuid RETURNING *`,
      [String(name).trim(), description || null, id]);
    const after = r.rows[0];

    const changes = diffFields(before, after, [{ key: 'name' }, { key: 'description' }]);
    if (Object.keys(changes).length > 0) {
      await logChange(client, { entityType: 'CATEGORY', entityId: id, entityLabel: after.name, action: 'UPDATE', changes, userId });
    }
    return after;
  });
};

const setCategoryActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM product_categories WHERE category_id = $1::uuid FOR UPDATE`, [id]);
    const category = cur.rows[0];
    if (!category) return null;
    if (category.is_active === isActive) {
      throw new AppError(400, isActive ? 'La categoría ya está activa' : 'La categoría ya está desactivada');
    }

    if (!isActive) {
      const n = await client.query(
        `SELECT COUNT(*) AS n FROM products WHERE category_id = $1::uuid AND is_active = true`, [id]);
      if (Number(n.rows[0].n) > 0) {
        throw new AppError(409, `No se puede desactivar: tiene ${n.rows[0].n} producto(s) activo(s). Reasígnalos a otra categoría primero.`);
      }
    }

    const r = await client.query(
      `UPDATE product_categories SET is_active = $2 WHERE category_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'CATEGORY', entityId: id, entityLabel: category.name,
      action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

const deleteCategory = async (id, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM product_categories WHERE category_id = $1::uuid FOR UPDATE`, [id]);
    const category = cur.rows[0];
    if (!category) return null;

    const usage = await client.query(`
      SELECT
        (SELECT COUNT(*) FROM products WHERE category_id = $1::uuid)               AS products,
        (SELECT COUNT(*) FROM inventory_movements WHERE category_id = $1::uuid)    AS movements,
        (SELECT COUNT(*) FROM sales_order_lines WHERE category_id = $1::uuid)      AS sales_lines
    `, [id]);
    const u = usage.rows[0];
    if (Number(u.products) + Number(u.movements) + Number(u.sales_lines) > 0) {
      throw new AppError(409,
        `No se puede eliminar: la categoría ya tiene historial (${u.products} producto(s), ${u.movements} movimiento(s), ` +
        `${u.sales_lines} línea(s) de venta). Desactívala para retirarla sin perder el historial.`);
    }

    await client.query(`DELETE FROM product_categories WHERE category_id = $1::uuid`, [id]);
    await logChange(client, {
      entityType: 'CATEGORY', entityId: id, entityLabel: category.name, action: 'DELETE',
      changes: { name: { old: category.name, new: null } }, userId,
    });
    return category;
  });
};

module.exports = {
  createProduct, updateProduct, setProductActive,
  addBomItem, removeBomItem,
  createCategory, updateCategory, setCategoryActive, deleteCategory,
};
