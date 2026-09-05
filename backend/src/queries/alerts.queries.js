const pool = require('../config/db');

const getSystemAlerts = async ({ status, severity, limit = 50 } = {}) => {
  const conditions = [];
  const params = [];
  let i = 1;

  if (status)   { conditions.push(`sa.status = $${i++}`);   params.push(status); }
  if (severity) { conditions.push(`sa.severity = $${i++}`); params.push(severity); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit);

  const result = await pool.query(`
    SELECT
      sa.*,
      u.first_name || ' ' || u.last_name AS acknowledged_by_name
    FROM system_alerts sa
    LEFT JOIN users u ON u.user_id = sa.acknowledged_by
    ${where}
    ORDER BY sa.triggered_at DESC
    LIMIT $${i}
  `, params);
  return result.rows;
};

const acknowledgeAlert = async (alert_id, user_id) => {
  const result = await pool.query(`
    UPDATE system_alerts
    SET
      status          = 'ACKNOWLEDGED',
      acknowledged_by = $1,
      acknowledged_at = NOW()
    WHERE alert_id = $2
    RETURNING *
  `, [user_id, alert_id]);
  return result.rows[0];
};

const checkWarehouseThresholds = async () => {
  const result = await pool.query(`
    SELECT
      warehouse_id,
      code,
      name,
      occupancy_pct,
      alert_threshold_pct,
      critical_threshold_pct,
      status
    FROM v_warehouse_occupancy
    WHERE status IN ('WARNING', 'CRITICAL')
  `);
  return result.rows;
};

const insertAlertIfNotRecent = async ({ entity_id, warehouse_id, severity, title, message, metric_value, threshold_value }) => {
  const existing = await pool.query(`
    SELECT alert_id FROM system_alerts
    WHERE entity_id   = $1
      AND alert_type  = 'SYSTEM'
      AND status      = 'PENDING'
      AND triggered_at > NOW() - INTERVAL '2 hours'
    LIMIT 1
  `, [entity_id]);

  if (existing.rows.length > 0) return null;

  const result = await pool.query(`
    INSERT INTO system_alerts (
      alert_id, alert_type, severity,
      entity_type, entity_id, warehouse_id,
      title, message, metric_value, threshold_value
    ) VALUES (
      gen_random_uuid(), 'SYSTEM', $1,
      'WAREHOUSE', $2, $3,
      $4, $5, $6, $7
    )
    RETURNING *
  `, [severity, entity_id, warehouse_id, title, message, metric_value, threshold_value]);
  return result.rows[0];
};

const getAlertRules = async (user_id) => {
  const result = await pool.query(`
    SELECT ar.*,
      u.first_name || ' ' || u.last_name AS created_by_name
    FROM alert_rules ar
    JOIN users u ON u.user_id = ar.created_by
    ORDER BY ar.name
  `);
  return result.rows;
};

const createAlertRule = async (data, user_id) => {
  const { name, description, entity_type, entity_id, metric, operator, threshold_value, notify_email } = data;
  const result = await pool.query(`
    INSERT INTO alert_rules (
      rule_id, created_by, name, description,
      entity_type, entity_id, metric, operator,
      threshold_value, notify_email
    ) VALUES (
      gen_random_uuid(), $1, $2, $3,
      $4, $5, $6, $7, $8, $9
    )
    RETURNING *
  `, [
    user_id, name, description || null,
    entity_type, entity_id || null, metric, operator,
    threshold_value, notify_email || false,
  ]);
  return result.rows[0];
};

const getAIRecommendations = async ({ status = 'PENDING' } = {}) => {
  const result = await pool.query(`
    SELECT
      ar.*,
      p.name  AS product_name,
      p.sku   AS product_sku,
      w.name  AS warehouse_name,
      u.first_name || ' ' || u.last_name AS resolved_by_name
    FROM ai_recommendations ar
    LEFT JOIN products    p ON p.product_id   = ar.product_id
    LEFT JOIN warehouses  w ON w.warehouse_id = ar.warehouse_id
    LEFT JOIN users       u ON u.user_id      = ar.resolved_by
    WHERE ar.status = $1
    ORDER BY ar.ml_confidence DESC, ar.generated_at DESC
  `, [status]);
  return result.rows;
};

const resolveRecommendation = async (rec_id, { status, resolution_notes }, user_id) => {
  const result = await pool.query(`
    UPDATE ai_recommendations
    SET
      status           = $1,
      resolution_notes = $2,
      resolved_by      = $3,
      resolved_at      = NOW()
    WHERE rec_id = $4
    RETURNING *
  `, [status, resolution_notes || null, user_id, rec_id]);
  return result.rows[0];
};

module.exports = {
  getSystemAlerts,
  acknowledgeAlert,
  checkWarehouseThresholds,
  insertAlertIfNotRecent,
  getAlertRules,
  createAlertRule,
  getAIRecommendations,
  resolveRecommendation,
};