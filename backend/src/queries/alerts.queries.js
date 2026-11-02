const pool = require('../config/db');
const { OPEN_ALERT_STATUSES } = require('../constants/alerts');

const buildWhere = (f) => {
  const conditions = [];
  const params = [];
  const add = (sql, value) => { params.push(value); conditions.push(sql.replace('?', `$${params.length}`)); };

  if (f.status === 'OPEN') add('sa.status = ANY(?::text[])', OPEN_ALERT_STATUSES);
  else if (f.status)       add('sa.status = ?', f.status);
  if (f.severity)     add('sa.severity = ?', f.severity);
  if (f.alert_type)   add('sa.alert_type = ?', f.alert_type);
  if (f.entity_type)  add('sa.entity_type = ?', f.entity_type);
  if (f.warehouse_id) add('sa.warehouse_id = ?::uuid', f.warehouse_id);
  if (f.date_from)    add('sa.triggered_at >= ?::date', f.date_from);
  if (f.date_to)      add('sa.triggered_at < (?::date + 1)', f.date_to);
  if (f.search) {
    params.push(`%${f.search}%`);
    const n = params.length;
    conditions.push(`(sa.title ILIKE $${n} OR sa.message ILIKE $${n} OR sa.entity_label ILIKE $${n})`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
};

const ORDER = `
  ORDER BY (sa.status = 'RESOLVED'),
           CASE sa.severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END,
           sa.triggered_at DESC
`;

const getAlerts = async (filters = {}, { limit = 25, offset = 0 } = {}) => {
  const { where, params } = buildWhere(filters);
  const [rows, count] = await Promise.all([
    pool.query(`
      SELECT
        sa.*,
        w.name AS warehouse_name,
        u.first_name || ' ' || u.last_name AS acknowledged_by_name,
        r.name AS rule_name
      FROM system_alerts sa
      LEFT JOIN warehouses  w ON w.warehouse_id = sa.warehouse_id
      LEFT JOIN users       u ON u.user_id = sa.acknowledged_by
      LEFT JOIN alert_rules r ON r.rule_id = sa.rule_id
      ${where}
      ${ORDER}
      LIMIT ${Number(limit)} OFFSET ${Number(offset)}
    `, params),
    pool.query(`SELECT COUNT(*) AS total FROM system_alerts sa ${where}`, params),
  ]);
  return { alerts: rows.rows, total: Number(count.rows[0].total) };
};

const getAlertSummary = async () => {
  const [bySeverity, byType] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*) AS open_total,
        COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
        COUNT(*) FILTER (WHERE severity = 'CRITICAL') AS critical,
        COUNT(*) FILTER (WHERE severity = 'WARNING')  AS warning,
        COUNT(*) FILTER (WHERE severity = 'INFO')     AS info,
        COUNT(*) FILTER (WHERE status = 'PENDING' AND severity = 'CRITICAL') AS pending_critical
      FROM system_alerts WHERE status = ANY($1::text[])
    `, [OPEN_ALERT_STATUSES]),
    pool.query(`
      SELECT alert_type, COUNT(*) AS n FROM system_alerts
      WHERE status = ANY($1::text[]) GROUP BY alert_type
    `, [OPEN_ALERT_STATUSES]),
  ]);
  const s = bySeverity.rows[0];
  return {
    open_total: Number(s.open_total), pending: Number(s.pending),
    critical: Number(s.critical), warning: Number(s.warning), info: Number(s.info),
    pending_critical: Number(s.pending_critical),
    by_type: Object.fromEntries(byType.rows.map((r) => [r.alert_type, Number(r.n)])),
  };
};

const getSystemAlertById = async (alert_id) => {
  const result = await pool.query(`SELECT * FROM system_alerts WHERE alert_id = $1::uuid`, [alert_id]);
  return result.rows[0];
};

const acknowledgeAlerts = async (alert_ids, user_id) => {
  const result = await pool.query(`
    UPDATE system_alerts SET status = 'ACKNOWLEDGED', acknowledged_by = $1, acknowledged_at = NOW()
    WHERE alert_id = ANY($2::uuid[]) AND status = 'PENDING'
    RETURNING alert_id
  `, [user_id, alert_ids]);
  return result.rows;
};

const RULE_SELECT = `
  SELECT ar.*,
    u.first_name || ' ' || u.last_name AS created_by_name,
    COALESCE(p.sku || ' — ' || p.name, r.sku || ' — ' || r.name, w.code || ' — ' || w.name) AS entity_label,
    (SELECT COUNT(*) FROM system_alerts sa WHERE sa.rule_id = ar.rule_id AND sa.status = ANY($1::text[])) AS open_alerts
  FROM alert_rules ar
  JOIN users u ON u.user_id = ar.created_by
  LEFT JOIN products      p ON ar.entity_type = 'PRODUCT'   AND p.product_id   = ar.entity_id
  LEFT JOIN raw_materials r ON ar.entity_type = 'MATERIAL'  AND r.material_id  = ar.entity_id
  LEFT JOIN warehouses    w ON ar.entity_type = 'WAREHOUSE' AND w.warehouse_id = ar.entity_id
`;

const getAlertRules = async ({ includeInactive = false } = {}) => {
  const result = await pool.query(`
    ${RULE_SELECT}
    WHERE ($2::boolean OR ar.is_active = true)
    ORDER BY ar.is_active DESC, ar.name
  `, [OPEN_ALERT_STATUSES, includeInactive]);
  return result.rows;
};

const getAlertRuleById = async (rule_id) => {
  const result = await pool.query(`${RULE_SELECT} WHERE ar.rule_id = $2::uuid`, [OPEN_ALERT_STATUSES, rule_id]);
  return result.rows[0];
};

const getAIRecommendations = async ({ status = 'PENDING' } = {}) => {
  const result = await pool.query(`
    SELECT
      ar.*,
      p.name  AS product_name,
      p.sku   AS product_sku,
      r.name  AS material_name,
      r.sku   AS material_sku,
      w.name  AS warehouse_name,
      u.first_name || ' ' || u.last_name AS resolved_by_name,
      g.mode AS generation_mode, g.model AS generation_model
    FROM ai_recommendations ar
    LEFT JOIN ai_generation_runs g ON g.generation_id = ar.generation_id
    LEFT JOIN products      p ON p.product_id   = ar.product_id
    LEFT JOIN raw_materials r ON r.material_id  = ar.material_id
    LEFT JOIN warehouses    w ON w.warehouse_id = ar.warehouse_id
    LEFT JOIN users         u ON u.user_id      = ar.resolved_by
    WHERE ar.status = $1
    ORDER BY ar.generated_at::date DESC, CASE ar.priority WHEN 'HIGH' THEN 0 WHEN 'MEDIUM' THEN 1 ELSE 2 END, ar.generated_at DESC
    LIMIT 200
  `, [status]);
  return result.rows;
};

const resolveRecommendation = async (rec_id, { status, resolution_notes }, user_id) => {
  const result = await pool.query(`
    UPDATE ai_recommendations
    SET status = $1, resolution_notes = $2, resolved_by = $3, resolved_at = NOW()
    WHERE rec_id = $4 AND status = 'PENDING'
    RETURNING *
  `, [status, resolution_notes || null, user_id, rec_id]);
  return result.rows[0];
};

module.exports = {
  getAlerts, getAlertSummary, getSystemAlertById, acknowledgeAlerts,
  getAlertRules, getAlertRuleById,
  getAIRecommendations, resolveRecommendation,
};
