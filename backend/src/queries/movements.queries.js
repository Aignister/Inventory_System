const pool = require('../config/db');
const { INBOUND_TYPES, OUTBOUND_TYPES } = require('../constants/movements');

const inList = (types) => types.map((t) => `'${t}'`).join(', ');

const FROM = `
  FROM inventory_movements m
  LEFT JOIN products           p  ON p.product_id    = m.product_id
  LEFT JOIN raw_materials      r  ON r.material_id   = m.material_id
  LEFT JOIN product_categories pc ON pc.category_id  = m.category_id
  JOIN      warehouses         w  ON w.warehouse_id  = m.warehouse_id
  LEFT JOIN warehouses         wd ON wd.warehouse_id = m.warehouse_dest_id
  LEFT JOIN users              u  ON u.user_id       = m.moved_by
  LEFT JOIN sales_orders       so ON so.order_id     = m.reference_id AND m.reference_type = 'SALE'
  LEFT JOIN purchase_orders    po ON po.order_id     = m.reference_id AND m.reference_type = 'PURCHASE'
`;

const SELECT = `
  SELECT
    m.movement_id,
    m.movement_type,
    m.reason_code,
    m.quantity,
    m.balance_after,
    m.balance_after_dest,
    m.unit_cost_at_time,
    m.quantity * COALESCE(m.unit_cost_at_time, 0) AS value,
    m.reference_type,
    m.reference_id,
    COALESCE(so.order_number, po.order_number) AS reference_label,
    m.document_number,
    m.moved_at,
    m.notes,
    m.product_id,
    m.material_id,
    p.name         AS product_name,
    p.sku          AS product_sku,
    r.name         AS material_name,
    r.sku          AS material_sku,
    COALESCE(p.unit_of_measure, r.unit_of_measure) AS unit_of_measure,
    pc.name        AS category_at_movement,
    m.warehouse_id,
    w.name         AS warehouse,
    w.code         AS warehouse_code,
    m.warehouse_dest_id,
    wd.name        AS warehouse_dest,
    u.first_name || ' ' || u.last_name AS moved_by
`;

const buildWhere = (f) => {
  const conditions = [];
  const params = [];
  const add = (sql, value) => { params.push(value); conditions.push(sql.replace('?', `$${params.length}`)); };

  if (f.product_id)    add('m.product_id = ?::uuid', f.product_id);
  if (f.material_id)   add('m.material_id = ?::uuid', f.material_id);
  if (f.item_kind === 'product')  conditions.push('m.product_id IS NOT NULL');
  if (f.item_kind === 'material') conditions.push('m.material_id IS NOT NULL');
  if (f.warehouse_id) {
    params.push(f.warehouse_id);
    conditions.push(`(m.warehouse_id = $${params.length}::uuid OR m.warehouse_dest_id = $${params.length}::uuid)`);
  }
  if (f.movement_type)  add('m.movement_type = ?', f.movement_type);
  if (f.reason_code)    add('m.reason_code = ?', f.reason_code);
  if (f.reference_type) add('m.reference_type = ?', f.reference_type);
  if (f.date_from)      add('m.moved_at >= ?::date', f.date_from);
  if (f.date_to)        add('m.moved_at < (?::date + 1)', f.date_to);
  if (f.search) {
    params.push(`%${f.search}%`);
    const n = params.length;
    conditions.push(`(p.name ILIKE $${n} OR p.sku ILIKE $${n} OR r.name ILIKE $${n} OR r.sku ILIKE $${n} OR m.document_number ILIKE $${n} OR so.order_number ILIKE $${n} OR po.order_number ILIKE $${n})`);
  }

  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
};

const getAllMovements = async (filters = {}, { limit = 50, offset = 0 } = {}) => {
  const { where, params } = buildWhere(filters);

  const [rows, summary] = await Promise.all([
    pool.query(`
      ${SELECT}
      ${FROM}
      ${where}
      ORDER BY m.moved_at DESC, m.movement_id
      LIMIT ${Number(limit)} OFFSET ${Number(offset)}
    `, params),
    pool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(m.quantity * COALESCE(m.unit_cost_at_time, 0)) FILTER (WHERE m.movement_type IN (${inList(INBOUND_TYPES)})), 0)  AS inbound_value,
        COALESCE(SUM(m.quantity * COALESCE(m.unit_cost_at_time, 0)) FILTER (WHERE m.movement_type IN (${inList(OUTBOUND_TYPES)})), 0) AS outbound_value,
        COUNT(*) FILTER (WHERE m.movement_type IN ('ADJUSTMENT_IN', 'ADJUSTMENT_OUT')) AS adjustments,
        COUNT(*) FILTER (WHERE m.movement_type = 'TRANSFER') AS transfers
      ${FROM}
      ${where}
    `, params),
  ]);

  const s = summary.rows[0];
  return {
    movements: rows.rows,
    total: Number(s.total),
    summary: {
      inbound_value: Number(s.inbound_value),
      outbound_value: Number(s.outbound_value),
      adjustments: Number(s.adjustments),
      transfers: Number(s.transfers),
    },
  };
};

const getMovementsForExport = async (filters = {}, max = 20000) => {
  const { where, params } = buildWhere(filters);
  const result = await pool.query(`
    ${SELECT}
    ${FROM}
    ${where}
    ORDER BY m.moved_at DESC, m.movement_id
    LIMIT ${Number(max)}
  `, params);
  return result.rows;
};

const getMovementById = async (movement_id) => {
  const one = await pool.query(`${SELECT} ${FROM} WHERE m.movement_id = $1::uuid`, [movement_id]);
  const movement = one.rows[0];
  if (!movement) return null;

  let related = [];
  if (movement.reference_id && ['TRANSFER', 'PRODUCTION'].includes(movement.reference_type)) {
    const rel = await pool.query(`
      ${SELECT} ${FROM}
      WHERE m.movement_id <> $1::uuid AND (m.reference_id = $2::uuid OR m.movement_id = $2::uuid)
      ORDER BY m.moved_at, m.movement_id
    `, [movement_id, movement.reference_id]);
    related = rel.rows;
  } else if (movement.reference_type === 'PRODUCTION') {
    const rel = await pool.query(`
      ${SELECT} ${FROM}
      WHERE m.reference_id = $1::uuid AND m.movement_id <> $1::uuid
      ORDER BY m.moved_at, m.movement_id
    `, [movement_id]);
    related = rel.rows;
  }
  return { movement, related };
};

module.exports = { getAllMovements, getMovementsForExport, getMovementById };
