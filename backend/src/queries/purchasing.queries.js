const pool = require('../config/db');
const { OPEN_STATUSES } = require('../constants/purchasing');
const { STOCKOUT_ALERT, INSIGHT_MAX_AGE_DAYS } = require('../constants/ml');
const { INSIGHTS_RUN, LATEST_RUNS } = require('./ml.queries');
const { stockoutRisk } = require('../utils/forecastRisk');

const ORDER_FROM = `
  FROM purchase_orders po
  JOIN suppliers s ON s.supplier_id = po.supplier_id
  LEFT JOIN warehouses w ON w.warehouse_id = po.warehouse_id
`;

const LATE_SQL = `(po.expected_date IS NOT NULL AND po.expected_date < CURRENT_DATE AND po.status = ANY(ARRAY['ORDERED','PARTIALLY_RECEIVED']))`;

const buildWhere = (f) => {
  const conditions = [];
  const params = [];
  const add = (sql, value) => { params.push(value); conditions.push(sql.replace('?', `$${params.length}`)); };

  if (f.status)      add('po.status = ?', f.status);
  if (f.supplier_id) add('po.supplier_id = ?::uuid', f.supplier_id);
  if (f.date_from)   add('po.order_date >= ?::date', f.date_from);
  if (f.date_to)     add('po.order_date <= ?::date', f.date_to);
  if (f.late)        conditions.push(LATE_SQL);
  if (f.material_id) add('EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.order_id = po.order_id AND l.material_id = ?::uuid)', f.material_id);
  if (f.search) {
    params.push(`%${f.search}%`);
    const n = params.length;
    conditions.push(`(po.order_number ILIKE $${n} OR s.name ILIKE $${n} OR s.code ILIKE $${n} OR po.supplier_reference ILIKE $${n})`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
};

const getOrders = async (filters = {}, { limit = 25, offset = 0 } = {}) => {
  const { where, params } = buildWhere(filters);

  const [rows, summary] = await Promise.all([
    pool.query(`
      SELECT
        po.order_id, po.order_number, po.status, po.origin, po.order_date, po.expected_date, po.received_date,
        po.total_amount, po.created_at, po.supplier_reference,
        s.supplier_id, s.name AS supplier_name, s.code AS supplier_code,
        w.name AS warehouse,
        (SELECT COUNT(*) FROM purchase_order_lines l WHERE l.order_id = po.order_id) AS lines_count,
        (SELECT COALESCE(SUM(l.quantity_ordered), 0)  FROM purchase_order_lines l WHERE l.order_id = po.order_id) AS units_ordered,
        (SELECT COALESCE(SUM(l.quantity_received), 0) FROM purchase_order_lines l WHERE l.order_id = po.order_id) AS units_received,
        ${LATE_SQL} AS is_late
      ${ORDER_FROM}
      ${where}
      ORDER BY po.order_date DESC, po.order_number DESC
      LIMIT ${Number(limit)} OFFSET ${Number(offset)}
    `, params),
    pool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(po.total_amount) FILTER (WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')), 0) AS purchased_total,
        COUNT(*) FILTER (WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')) AS in_transit,
        COUNT(*) FILTER (WHERE po.status = 'DRAFT') AS drafts,
        COUNT(*) FILTER (WHERE ${LATE_SQL}) AS late
      ${ORDER_FROM}
      ${where}
    `, params),
  ]);

  const s = summary.rows[0];
  return {
    orders: rows.rows,
    total: Number(s.total),
    summary: {
      purchased_total: Number(s.purchased_total),
      in_transit: Number(s.in_transit),
      drafts: Number(s.drafts),
      late: Number(s.late),
    },
  };
};

const getOrderById = async (order_id) => {
  const orderResult = await pool.query(`
    SELECT
      po.*,
      s.name  AS supplier_name,
      s.code  AS supplier_code,
      s.email AS supplier_email,
      s.phone AS supplier_phone,
      s.contact_name AS supplier_contact,
      s.on_time_delivery_rate AS supplier_on_time_rate,
      s.is_active AS supplier_active,
      w.name  AS warehouse,
      w.is_active AS warehouse_active,
      u.first_name || ' ' || u.last_name AS created_by_name,
      ${LATE_SQL} AS is_late
    FROM purchase_orders po
    JOIN suppliers s ON s.supplier_id = po.supplier_id
    LEFT JOIN warehouses w ON w.warehouse_id = po.warehouse_id
    LEFT JOIN users u ON u.user_id = po.created_by
    WHERE po.order_id = $1
  `, [order_id]);
  const order = orderResult.rows[0];
  if (!order) return null;

  const [lines, receipts, stats] = await Promise.all([
    pool.query(`
      SELECT
        l.line_id, l.material_id, l.quantity_ordered, l.quantity_received,
        l.quantity_ordered - l.quantity_received AS quantity_pending,
        l.unit_cost, l.total_cost,
        m.sku, m.name AS material_name, m.unit_of_measure, m.is_active AS material_active,
        m.reorder_point,
        COALESCE((SELECT SUM(ms.quantity_available) FROM material_stock ms WHERE ms.material_id = l.material_id), 0) AS available_now,
        sup.unit_cost AS agreed_cost
      FROM purchase_order_lines l
      JOIN raw_materials m ON m.material_id = l.material_id
      LEFT JOIN material_suppliers sup ON sup.material_id = l.material_id AND sup.supplier_id = $2
      WHERE l.order_id = $1
      ORDER BY m.name
    `, [order_id, order.supplier_id]),
    pool.query(`
      SELECT r.receipt_id, r.receipt_number, r.received_at, r.supplier_document, r.notes,
             w.name AS warehouse,
             u.first_name || ' ' || u.last_name AS received_by_name,
             rl.quantity, m.sku, m.name AS material_name, m.unit_of_measure
      FROM purchase_receipts r
      JOIN purchase_receipt_lines rl ON rl.receipt_id = r.receipt_id
      JOIN purchase_order_lines l ON l.line_id = rl.line_id
      JOIN raw_materials m ON m.material_id = l.material_id
      LEFT JOIN warehouses w ON w.warehouse_id = r.warehouse_id
      LEFT JOIN users u ON u.user_id = r.received_by
      WHERE r.order_id = $1
      ORDER BY r.received_at, m.name
    `, [order_id]),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'RECEIVED') AS received_orders,
        ROUND(AVG(received_date - order_date) FILTER (WHERE status = 'RECEIVED' AND received_date IS NOT NULL), 1) AS avg_lead_days
      FROM purchase_orders WHERE supplier_id = $1
    `, [order.supplier_id]),
  ]);

  const grouped = new Map();
  for (const row of receipts.rows) {
    if (!grouped.has(row.receipt_id)) {
      grouped.set(row.receipt_id, {
        receipt_id: row.receipt_id, receipt_number: row.receipt_number, received_at: row.received_at,
        supplier_document: row.supplier_document, notes: row.notes, warehouse: row.warehouse,
        received_by_name: row.received_by_name, items: [],
      });
    }
    grouped.get(row.receipt_id).items.push({
      sku: row.sku, material_name: row.material_name, unit_of_measure: row.unit_of_measure, quantity: row.quantity,
    });
  }

  return {
    ...order,
    lines: lines.rows,
    receipts: [...grouped.values()],
    supplier_stats: {
      received_orders: Number(stats.rows[0].received_orders),
      avg_lead_days: stats.rows[0].avg_lead_days === null ? null : Number(stats.rows[0].avg_lead_days),
    },
  };
};

const getReorderSuggestions = async () => {
  const result = await pool.query(`
    WITH stock AS (
      SELECT material_id, COALESCE(SUM(quantity_available), 0) AS available, COALESCE(SUM(quantity_on_hand), 0) AS on_hand
      FROM material_stock GROUP BY material_id
    ), incoming AS (
      SELECT l.material_id,
             SUM(l.quantity_ordered - l.quantity_received) FILTER (WHERE po.status = ANY($1::text[])) AS on_order,
             SUM(l.quantity_ordered) FILTER (WHERE po.status = 'DRAFT') AS in_draft
      FROM purchase_order_lines l JOIN purchase_orders po ON po.order_id = l.order_id
      GROUP BY l.material_id
    ), pick AS (
      SELECT DISTINCT ON (ms.material_id) ms.material_id, ms.supplier_id, ms.unit_cost, ms.lead_time_days, ms.is_preferred
      FROM material_suppliers ms JOIN suppliers s ON s.supplier_id = ms.supplier_id AND s.is_active
      ORDER BY ms.material_id, ms.is_preferred DESC, ms.unit_cost ASC NULLS LAST
    ), ins AS (
      SELECT i.material_id, i.avg_daily_demand, i.suggested_safety_stock, i.suggested_reorder_point
      FROM ml_insights i
      WHERE i.material_id IS NOT NULL AND i.run_id = (${INSIGHTS_RUN}) AND i.as_of_date >= CURRENT_DATE - $2::int
    ), fc AS (
      SELECT p.material_id, p.predicted_demand AS forecast_30d, p.confidence_upper AS forecast_30d_high
      FROM ml_predictions p
      WHERE p.material_id IS NOT NULL AND p.run_id = (SELECT run_id FROM (${LATEST_RUNS}) lr WHERE horizon_days = 30)
    )
    SELECT
      m.material_id, m.sku, m.name, m.unit_of_measure, m.reorder_point, m.reorder_quantity,
      COALESCE(st.available, 0) AS available, COALESCE(st.on_hand, 0) AS on_hand,
      COALESCE(inc.on_order, 0) AS on_order, COALESCE(inc.in_draft, 0) AS in_draft,
      p.supplier_id, s.name AS supplier_name, p.is_preferred,
      COALESCE(p.unit_cost, m.unit_cost) AS unit_cost,
      COALESCE(p.lead_time_days, m.lead_time_days) AS lead_time_days,
      ins.avg_daily_demand, ins.suggested_safety_stock, ins.suggested_reorder_point, fc.forecast_30d, fc.forecast_30d_high
    FROM raw_materials m
    LEFT JOIN stock st ON st.material_id = m.material_id
    LEFT JOIN incoming inc ON inc.material_id = m.material_id
    LEFT JOIN pick p ON p.material_id = m.material_id
    LEFT JOIN suppliers s ON s.supplier_id = p.supplier_id
    LEFT JOIN ins ON ins.material_id = m.material_id
    LEFT JOIN fc ON fc.material_id = m.material_id
    WHERE m.is_active AND (
      (m.reorder_point > 0 AND COALESCE(st.available, 0) + COALESCE(inc.on_order, 0) <= m.reorder_point)
      OR ins.material_id IS NOT NULL
    )
    ORDER BY (COALESCE(st.available, 0) + COALESCE(inc.on_order, 0)) / NULLIF(m.reorder_point, 0), m.name
  `, [OPEN_STATUSES, INSIGHT_MAX_AGE_DAYS]);

  const suggestions = [];
  for (const r of result.rows) {
    const position = Number(r.available) + Number(r.on_order);
    const rop = Number(r.reorder_point);
    const hasForecast = r.suggested_reorder_point != null;
    const risk = hasForecast ? stockoutRisk(position, r) : null;
    const belowRop = rop > 0 && position <= rop;
    if (!belowRop && !(risk >= STOCKOUT_ALERT)) continue;

    const mlRop = hasForecast ? Number(r.suggested_reorder_point) : 0;
    const target = Math.max(rop, mlRop);
    const step = Number(r.reorder_quantity) > 0 ? Number(r.reorder_quantity) : (rop || Math.ceil(mlRop) || 1);
    const suggested = step * Math.max(1, Math.ceil((target - position + 1) / step));
    const mu = hasForecast ? Number(r.avg_daily_demand) : 0;
    suggestions.push({
      ...r,
      available: Number(r.available), on_hand: Number(r.on_hand), on_order: Number(r.on_order), in_draft: Number(r.in_draft),
      position,
      reason: belowRop ? 'REORDER_POINT' : 'FORECAST',
      stockout_risk: risk,
      avg_daily_demand: hasForecast ? mu : null,
      suggested_reorder_point: hasForecast ? mlRop : null,
      forecast_30d: r.forecast_30d == null ? null : Number(r.forecast_30d),
      forecast_30d_high: r.forecast_30d_high == null ? null : Number(r.forecast_30d_high),
      cover_days_after: mu > 0 ? (position + suggested) / mu : null,
      suggested_quantity: suggested,
      unit_cost: Number(r.unit_cost),
      estimated_cost: Math.round(suggested * Number(r.unit_cost) * 100) / 100,
    });
  }
  return suggestions;
};

const getOnOrderByMaterial = async () => {
  const result = await pool.query(`
    SELECT l.material_id, SUM(l.quantity_ordered - l.quantity_received) AS on_order,
           MIN(po.expected_date) AS next_expected
    FROM purchase_order_lines l JOIN purchase_orders po ON po.order_id = l.order_id
    WHERE po.status = ANY($1::text[])
    GROUP BY l.material_id
  `, [OPEN_STATUSES]);
  return result.rows;
};

module.exports = { getOrders, getOrderById, getReorderSuggestions, getOnOrderByMaterial };
