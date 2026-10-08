const pool = require('../config/db');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { ENTITY_METRICS, OPERATORS, SEVERITIES } = require('../constants/alerts');
const { diffFields, logChange } = require('./audit.service');

const FIELDS = [
  { key: 'name' }, { key: 'description' }, { key: 'entity_type' }, { key: 'entity_id' },
  { key: 'metric' }, { key: 'operator' }, { key: 'threshold_value', type: 'number' }, { key: 'severity' },
];
const ENTITY_TABLE = {
  PRODUCT:   { table: 'products',      id: 'product_id',   label: `sku || ' — ' || name` },
  MATERIAL:  { table: 'raw_materials', id: 'material_id',  label: `sku || ' — ' || name` },
  WAREHOUSE: { table: 'warehouses',    id: 'warehouse_id', label: `code || ' — ' || name` },
};

const validate = async (client, r) => {
  if (!r.name || !String(r.name).trim()) throw new AppError(400, 'El nombre es requerido');
  const metrics = ENTITY_METRICS[r.entity_type];
  if (!metrics) throw new AppError(400, `Tipo de entidad inválido. Válidos: ${Object.keys(ENTITY_METRICS).join(', ')}`);
  if (!metrics[r.metric]) throw new AppError(400, `Métrica inválida para ${r.entity_type}. Válidas: ${Object.keys(metrics).join(', ')}`);
  if (!OPERATORS.includes(r.operator)) throw new AppError(400, `Operador inválido. Válidos: ${OPERATORS.join(' ')}`);
  if (r.threshold_value === '' || r.threshold_value === null || r.threshold_value === undefined || Number.isNaN(Number(r.threshold_value))) {
    throw new AppError(400, 'El valor umbral debe ser un número');
  }
  if (!SEVERITIES.includes(r.severity)) throw new AppError(400, `Severidad inválida. Válidas: ${SEVERITIES.join(', ')}`);

  if (r.entity_id) {
    const t = ENTITY_TABLE[r.entity_type];
    const found = await client.query(`SELECT ${t.label} AS label FROM ${t.table} WHERE ${t.id} = $1::uuid`, [r.entity_id]);
    if (!found.rows[0]) throw new AppError(400, 'La entidad especificada no existe');
    return found.rows[0].label;
  }
  return null;
};

const createRule = async (data, userId) => {
  return withTransaction(async (client) => {
    const rule = {
      ...data, severity: data.severity || 'WARNING',
      entity_id: data.entity_id || null, description: data.description || null,
    };
    await validate(client, rule);

    const r = await client.query(`
      INSERT INTO alert_rules (rule_id, created_by, name, description, entity_type, entity_id, metric, operator, threshold_value, severity)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `, [userId, String(rule.name).trim(), rule.description, rule.entity_type, rule.entity_id, rule.metric, rule.operator, Number(rule.threshold_value), rule.severity]);
    const created = r.rows[0];
    await logChange(client, {
      entityType: 'ALERT_RULE', entityId: created.rule_id, entityLabel: created.name,
      action: 'CREATE', changes: diffFields({}, created, FIELDS), userId,
    });
    return created;
  });
};

const updateRule = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM alert_rules WHERE rule_id = $1::uuid FOR UPDATE`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const { key } of FIELDS) if (data[key] !== undefined) merged[key] = data[key] === '' ? null : data[key];
    if (data.entity_type !== undefined && data.entity_type !== before.entity_type && data.entity_id === undefined) merged.entity_id = null;
    await validate(client, merged);

    const r = await client.query(`
      UPDATE alert_rules SET name = $1, description = $2, entity_type = $3, entity_id = $4,
        metric = $5, operator = $6, threshold_value = $7, severity = $8
      WHERE rule_id = $9::uuid RETURNING *
    `, [String(merged.name).trim(), merged.description || null, merged.entity_type, merged.entity_id || null, merged.metric, merged.operator, Number(merged.threshold_value), merged.severity, id]);
    const after = r.rows[0];

    const changes = diffFields(before, after, FIELDS);
    if (Object.keys(changes).length > 0) {
      await logChange(client, { entityType: 'ALERT_RULE', entityId: id, entityLabel: after.name, action: 'UPDATE', changes, userId });
    }
    return after;
  });
};

const setRuleActive = async (id, isActive, userId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`SELECT * FROM alert_rules WHERE rule_id = $1::uuid FOR UPDATE`, [id]);
    const rule = cur.rows[0];
    if (!rule) return null;
    if (rule.is_active === isActive) throw new AppError(400, isActive ? 'La regla ya está activa' : 'La regla ya está desactivada');

    const r = await client.query(`UPDATE alert_rules SET is_active = $2 WHERE rule_id = $1::uuid RETURNING *`, [id, isActive]);
    await logChange(client, {
      entityType: 'ALERT_RULE', entityId: id, entityLabel: rule.name, action: isActive ? 'REACTIVATE' : 'DEACTIVATE',
      changes: { is_active: { old: !isActive, new: isActive } }, userId,
    });
    return r.rows[0];
  });
};

const getRuleTargets = async () => {
  const [products, materials, warehouses] = await Promise.all([
    pool.query(`SELECT product_id AS id, sku || ' — ' || name AS label FROM products WHERE is_active ORDER BY name`),
    pool.query(`SELECT material_id AS id, sku || ' — ' || name AS label FROM raw_materials WHERE is_active ORDER BY name`),
    pool.query(`SELECT warehouse_id AS id, code || ' — ' || name AS label FROM warehouses WHERE is_active ORDER BY name`),
  ]);
  return { PRODUCT: products.rows, MATERIAL: materials.rows, WAREHOUSE: warehouses.rows };
};

module.exports = { createRule, updateRule, setRuleActive, getRuleTargets };
