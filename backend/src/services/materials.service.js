const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { diffFields, logChange } = require('./audit.service');

const MATERIAL_FIELDS = [
  { key: 'name' },
  { key: 'description' },
  { key: 'unit_of_measure' },
  { key: 'unit_cost',          type: 'number' },
  { key: 'reorder_point',      type: 'number' },
  { key: 'reorder_quantity',   type: 'number' },
  { key: 'lead_time_days',     type: 'number' },
  { key: 'lead_time_variance', type: 'number' },
  { key: 'weight_kg',          type: 'number' },
  { key: 'volume_m3',          type: 'number' },
];
const EDITABLE = MATERIAL_FIELDS.map((f) => f.key);
const NULLABLE = ['description', 'weight_kg'];

const labelOf = (m) => `${m.sku} — ${m.name}`;

const validateMaterial = (m) => {
  if (!m.name || !String(m.name).trim()) throw new AppError(400, 'El nombre es requerido');

  const volume = Number(m.volume_m3);
  if (!(volume > 0) || volume >= 100) throw new AppError(400, 'El volumen (m³) es requerido y debe ser mayor a 0 y menor a 100');
  if (!(Number(m.unit_cost) >= 0)) throw new AppError(400, 'El costo unitario no puede ser negativo');
  for (const [key, label] of [
    ['reorder_point', 'El punto de reorden'], ['reorder_quantity', 'La cantidad de reorden'],
    ['lead_time_days', 'El lead time'], ['lead_time_variance', 'La varianza del lead time'],
  ]) {
    if (!(Number(m[key]) >= 0) || !Number.isInteger(Number(m[key]))) throw new AppError(400, `${label} debe ser un entero mayor o igual a 0`);
  }
  if (m.weight_kg != null && m.weight_kg !== '' && !(Number(m.weight_kg) >= 0)) throw new AppError(400, 'El peso no puede ser negativo');
};

const createMaterial = async (data, userId) => {
  if (!data.sku || !String(data.sku).trim()) throw new AppError(400, 'El SKU es requerido');
  const m = {
    ...data,
    unit_cost: data.unit_cost ?? 0, reorder_point: data.reorder_point ?? 0, reorder_quantity: data.reorder_quantity ?? 0,
    lead_time_days: data.lead_time_days ?? 0, lead_time_variance: data.lead_time_variance ?? 0,
  };
  validateMaterial(m);

  return withTransaction(async (client) => {
    const r = await client.query(`
      INSERT INTO raw_materials (
        material_id, sku, name, description, unit_of_measure, unit_cost,
        reorder_point, reorder_quantity, lead_time_days, lead_time_variance, weight_kg, volume_m3
      ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *
    `, [
      String(m.sku).trim(), String(m.name).trim(), m.description || null, m.unit_of_measure || 'PZA', m.unit_cost,
      m.reorder_point, m.reorder_quantity, m.lead_time_days, m.lead_time_variance, m.weight_kg ?? null, m.volume_m3,
    ]);
    const material = r.rows[0];
    await logChange(client, {
      entityType: 'MATERIAL', entityId: material.material_id, entityLabel: labelOf(material),
      action: 'CREATE', changes: diffFields({}, material, MATERIAL_FIELDS), userId,
    });
    return material;
  });
};

const updateMaterial = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM raw_materials WHERE material_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const key of EDITABLE) {
      if (data[key] === undefined) continue;
      merged[key] = NULLABLE.includes(key) && (data[key] === '' || data[key] === null) ? null : data[key];
    }
    validateMaterial(merged);

    if (merged.unit_of_measure && merged.unit_of_measure !== before.unit_of_measure) {
      const used = await client.query(`
        SELECT
          (SELECT COUNT(*) FROM inventory_movements WHERE material_id = $1::uuid) AS movements,
          (SELECT COUNT(*) FROM bill_of_materials   WHERE material_id = $1::uuid) AS recipes
      `, [id]);
      if (Number(used.rows[0].movements) > 0 || Number(used.rows[0].recipes) > 0) {
        throw new AppError(409, 'No se puede cambiar la unidad de medida: el material ya tiene movimientos o se usa en recetas.');
      }
    }

    const r = await client.query(`
      UPDATE raw_materials SET
        name = $1, description = $2, unit_of_measure = $3, unit_cost = $4,
        reorder_point = $5, reorder_quantity = $6, lead_time_days = $7, lead_time_variance = $8,
        weight_kg = $9, volume_m3 = $10, updated_at = NOW()
      WHERE material_id = $11::uuid
      RETURNING *
    `, [
      String(merged.name).trim(), merged.description || null, merged.unit_of_measure, merged.unit_cost,
      merged.reorder_point, merged.reorder_quantity, merged.lead_time_days, merged.lead_time_variance,
      merged.weight_kg, merged.volume_m3, id,
    ]);
    const after = r.rows[0];

    const changes = diffFields(before, after, MATERIAL_FIELDS);
    if (Object.keys(changes).length > 0) {
      await logChange(client, {
        entityType: 'MATERIAL', entityId: id, entityLabel: labelOf(after), action: 'UPDATE', changes, userId,
      });
    }
    return after;
  });
};

const setMaterialActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM raw_materials WHERE material_id = $1::uuid FOR UPDATE`, [id]);
    const material = cur.rows[0];
    if (!material) return null;
    if (material.is_active === isActive) {
      throw new AppError(400, isActive ? 'El material ya está activo' : 'El material ya está desactivado');
    }

    if (!isActive) {
      const stock = await client.query(
        `SELECT COALESCE(SUM(quantity_on_hand), 0) AS total, COUNT(*) FILTER (WHERE quantity_on_hand > 0) AS warehouses
         FROM material_stock WHERE material_id = $1::uuid`, [id]);
      if (Number(stock.rows[0].total) > 0) {
        throw new AppError(409,
          `No se puede desactivar: aún hay ${Number(stock.rows[0].total)} ${material.unit_of_measure} en ${stock.rows[0].warehouses} almacén(es). ` +
          `Dalo de baja con un ajuste o transfiérelo primero.`);
      }
      const usage = await client.query(`
        SELECT p.sku FROM bill_of_materials b JOIN products p ON p.product_id = b.product_id
        WHERE b.material_id = $1::uuid AND p.is_active = true ORDER BY p.sku`, [id]);
      if (usage.rows.length > 0) {
        const list = usage.rows.slice(0, 5).map((x) => x.sku).join(', ');
        throw new AppError(409,
          `No se puede desactivar: lo usan ${usage.rows.length} producto(s) activo(s) en su receta (${list}${usage.rows.length > 5 ? '…' : ''}). ` +
          `Quítalo de esas recetas primero.`);
      }
    }

    const r = await client.query(
      `UPDATE raw_materials SET is_active = $2, updated_at = NOW() WHERE material_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'MATERIAL', entityId: id, entityLabel: labelOf(material),
      action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

const LINK_FIELDS = [
  { key: 'unit_cost', type: 'number' },
  { key: 'lead_time_days', type: 'number' },
  { key: 'is_preferred', type: 'bool' },
];

const linkSupplier = async (materialId, supplierId, data, userId) => {
  const unitCost = data.unit_cost === '' || data.unit_cost == null ? null : Number(data.unit_cost);
  const leadTime = data.lead_time_days === '' || data.lead_time_days == null ? null : Number(data.lead_time_days);
  if (unitCost !== null && !(unitCost >= 0)) throw new AppError(400, 'El costo no puede ser negativo');
  if (leadTime !== null && !(leadTime >= 0 && Number.isInteger(leadTime))) throw new AppError(400, 'El lead time debe ser un entero mayor o igual a 0');
  const isPreferred = data.is_preferred === true;

  return withTransaction(async (client) => {
    const mat = await client.query(`SELECT * FROM raw_materials WHERE material_id = $1::uuid FOR UPDATE`, [materialId]);
    const material = mat.rows[0];
    if (!material) throw new AppError(404, 'Material no encontrado');
    if (!material.is_active) throw new AppError(400, 'El material está desactivado');
    const sup = await client.query(`SELECT * FROM suppliers WHERE supplier_id = $1::uuid`, [supplierId]);
    const supplier = sup.rows[0];
    if (!supplier) throw new AppError(404, 'Proveedor no encontrado');

    const existing = await client.query(
      `SELECT * FROM material_suppliers WHERE material_id = $1::uuid AND supplier_id = $2::uuid`, [materialId, supplierId]);
    const before = existing.rows[0];
    if (!before && !supplier.is_active) throw new AppError(400, 'No se puede vincular un proveedor desactivado');

    if (isPreferred) {
      await client.query(
        `UPDATE material_suppliers SET is_preferred = false WHERE material_id = $1::uuid AND supplier_id <> $2::uuid`,
        [materialId, supplierId]);
    }

    const r = await client.query(`
      INSERT INTO material_suppliers (material_id, supplier_id, is_preferred, unit_cost, lead_time_days)
      VALUES ($1::uuid, $2::uuid, $3, $4, $5)
      ON CONFLICT (material_id, supplier_id)
      DO UPDATE SET is_preferred = EXCLUDED.is_preferred, unit_cost = EXCLUDED.unit_cost, lead_time_days = EXCLUDED.lead_time_days
      RETURNING *
    `, [materialId, supplierId, isPreferred, unitCost, leadTime]);
    const after = r.rows[0];

    const changes = diffFields(before || {}, after, LINK_FIELDS);
    if (!before || Object.keys(changes).length > 0) {
      await logChange(client, {
        entityType: 'MATERIAL', entityId: materialId, entityLabel: labelOf(material), action: 'UPDATE', userId,
        changes: { supplier_link: { op: before ? 'changed' : 'added', supplier_code: supplier.code, supplier_name: supplier.name, fields: changes } },
      });
    }
    return after;
  });
};

const unlinkSupplier = async (materialId, supplierId, userId) => {
  return withTransaction(async (client) => {
    const r = await client.query(`
      SELECT ms.*, r.sku, r.name AS material_name, s.code, s.name AS supplier_name
      FROM material_suppliers ms
      JOIN raw_materials r ON r.material_id = ms.material_id
      JOIN suppliers s ON s.supplier_id = ms.supplier_id
      WHERE ms.material_id = $1::uuid AND ms.supplier_id = $2::uuid FOR UPDATE OF ms
    `, [materialId, supplierId]);
    const link = r.rows[0];
    if (!link) return null;

    await client.query(`DELETE FROM material_suppliers WHERE material_id = $1::uuid AND supplier_id = $2::uuid`, [materialId, supplierId]);
    await logChange(client, {
      entityType: 'MATERIAL', entityId: materialId, entityLabel: `${link.sku} — ${link.material_name}`, action: 'UPDATE', userId,
      changes: { supplier_link: { op: 'removed', supplier_code: link.code, supplier_name: link.supplier_name, fields: {} } },
    });
    return link;
  });
};

const SUPPLIER_FIELDS = [
  { key: 'name' }, { key: 'contact_name' }, { key: 'email' }, { key: 'phone' },
  { key: 'address' }, { key: 'city' }, { key: 'state' }, { key: 'country_code' },
  { key: 'quality_score', type: 'number' },
  { key: 'on_time_delivery_rate', type: 'number' },
  { key: 'defect_rate', type: 'number' },
];
const SUPPLIER_NULLABLE = ['contact_name', 'email', 'phone', 'address', 'city', 'state', 'quality_score', 'on_time_delivery_rate', 'defect_rate'];
const SUPPLIER_EDITABLE = SUPPLIER_FIELDS.map((f) => f.key);

const validateSupplier = (s) => {
  if (!s.name || !String(s.name).trim()) throw new AppError(400, 'El nombre es requerido');
  if (s.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) throw new AppError(400, 'El correo electrónico no es válido');
  if (s.country_code && String(s.country_code).length !== 2) throw new AppError(400, 'El país debe ser un código de 2 letras (ej. MX)');
  for (const key of ['quality_score', 'on_time_delivery_rate', 'defect_rate']) {
    if (s[key] != null && s[key] !== '' && !(Number(s[key]) >= 0 && Number(s[key]) <= 1)) {
      throw new AppError(400, 'Los indicadores de desempeño deben estar entre 0 y 1');
    }
  }
};

const createSupplier = async (data, userId) => {
  if (!data.code || !String(data.code).trim()) throw new AppError(400, 'El código es requerido');
  validateSupplier(data);

  return withTransaction(async (client) => {
    const r = await client.query(`
      INSERT INTO suppliers (supplier_id, code, name, contact_name, email, phone, address, city, state, country_code)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `, [
      String(data.code).trim(), String(data.name).trim(), data.contact_name || null, data.email || null, data.phone || null,
      data.address || null, data.city || null, data.state || null, (data.country_code || 'MX').toUpperCase(),
    ]);
    const supplier = r.rows[0];
    await logChange(client, {
      entityType: 'SUPPLIER', entityId: supplier.supplier_id, entityLabel: `${supplier.code} — ${supplier.name}`,
      action: 'CREATE', changes: diffFields({}, supplier, SUPPLIER_FIELDS), userId,
    });
    return supplier;
  });
};

const updateSupplier = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM suppliers WHERE supplier_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const key of SUPPLIER_EDITABLE) {
      if (data[key] === undefined) continue;
      merged[key] = SUPPLIER_NULLABLE.includes(key) && (data[key] === '' || data[key] === null) ? null : data[key];
    }
    validateSupplier(merged);

    const r = await client.query(`
      UPDATE suppliers SET
        name = $1, contact_name = $2, email = $3, phone = $4, address = $5, city = $6, state = $7,
        country_code = $8, quality_score = $9, on_time_delivery_rate = $10, defect_rate = $11, updated_at = NOW()
      WHERE supplier_id = $12::uuid
      RETURNING *
    `, [
      String(merged.name).trim(), merged.contact_name || null, merged.email || null, merged.phone || null,
      merged.address || null, merged.city || null, merged.state || null, String(merged.country_code || 'MX').toUpperCase(),
      merged.quality_score, merged.on_time_delivery_rate, merged.defect_rate, id,
    ]);
    const after = r.rows[0];

    const changes = diffFields(before, after, SUPPLIER_FIELDS);
    if (Object.keys(changes).length > 0) {
      await logChange(client, {
        entityType: 'SUPPLIER', entityId: id, entityLabel: `${after.code} — ${after.name}`, action: 'UPDATE', changes, userId,
      });
    }
    return after;
  });
};

const setSupplierActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM suppliers WHERE supplier_id = $1::uuid FOR UPDATE`, [id]);
    const supplier = cur.rows[0];
    if (!supplier) return null;
    if (supplier.is_active === isActive) {
      throw new AppError(400, isActive ? 'El proveedor ya está activo' : 'El proveedor ya está desactivado');
    }

    if (!isActive) {
      const pref = await client.query(`
        SELECT r.sku FROM material_suppliers ms JOIN raw_materials r ON r.material_id = ms.material_id
        WHERE ms.supplier_id = $1::uuid AND ms.is_preferred = true AND r.is_active = true ORDER BY r.sku`, [id]);
      if (pref.rows.length > 0) {
        const list = pref.rows.slice(0, 5).map((x) => x.sku).join(', ');
        throw new AppError(409,
          `No se puede desactivar: es el proveedor preferido de ${pref.rows.length} material(es) activo(s) (${list}${pref.rows.length > 5 ? '…' : ''}). ` +
          `Asigna otro proveedor preferido primero.`);
      }
    }

    const r = await client.query(
      `UPDATE suppliers SET is_active = $2, updated_at = NOW() WHERE supplier_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'SUPPLIER', entityId: id, entityLabel: `${supplier.code} — ${supplier.name}`,
      action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

module.exports = {
  createMaterial, updateMaterial, setMaterialActive,
  linkSupplier, unlinkSupplier,
  createSupplier, updateSupplier, setSupplierActive,
};
