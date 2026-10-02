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
      w.name AS warehouse_name,
      u.first_name || ' ' || u.last_name AS acknowledged_by_name
    FROM system_alerts sa
    LEFT JOIN warehouses w ON w.warehouse_id = sa.warehouse_id
    LEFT JOIN users u ON u.user_id = sa.acknowledged_by
    ${where}
    ORDER BY sa.triggered_at DESC
    LIMIT $${i}
  `, params);
  return result.rows;
};

const getSystemAlertById = async (alert_id) => {
  const result = await pool.query(`SELECT * FROM system_alerts WHERE alert_id = $1`, [alert_id]);
  return result.rows[0];
};

const acknowledgeAlert = async (alert_id, user_id) => {
  const result = await pool.query(`
    UPDATE system_alerts
    SET
      status          = 'ACKNOWLEDGED',
      acknowledged_by = $1,
      acknowledged_at = NOW()
    WHERE alert_id = $2 AND status = 'PENDING'
    RETURNING *
  `, [user_id, alert_id]);
  return result.rows[0];
};

const resolveAlert = async (alert_id) => {
  const result = await pool.query(`
    UPDATE system_alerts
    SET status = 'RESOLVED', resolved_at = NOW()
    WHERE alert_id = $1
    RETURNING *
  `, [alert_id]);
  return result.rows[0];
};

const getWarehouseOccupancyStatuses = async () => {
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
  `);
  return result.rows;
};

const findOpenSystemAlert = async (entity_id) => {
  const result = await pool.query(`
    SELECT alert_id, severity
    FROM system_alerts
    WHERE entity_id = $1 AND alert_type = 'SYSTEM' AND status IN ('PENDING', 'ACKNOWLEDGED')
    ORDER BY triggered_at DESC
    LIMIT 1
  `, [entity_id]);
  return result.rows[0];
};

const createSystemAlert = async ({ entity_id, warehouse_id, severity, title, message, metric_value, threshold_value }) => {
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

const getAlertRules = async () => {
  const result = await pool.query(`
    SELECT ar.*,
      u.first_name || ' ' || u.last_name AS created_by_name
    FROM alert_rules ar
    JOIN users u ON u.user_id = ar.created_by
    WHERE ar.is_active = true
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

const updateAlertRule = async (rule_id, data) => {
  const { name, description, entity_type, entity_id, metric, operator, threshold_value, notify_email } = data;
  const result = await pool.query(`
    UPDATE alert_rules SET
      name             = $1,
      description      = $2,
      entity_type      = COALESCE($3, entity_type),
      entity_id        = $4,
      metric           = COALESCE($5, metric),
      operator         = COALESCE($6, operator),
      threshold_value  = COALESCE($7, threshold_value),
      notify_email     = COALESCE($8, notify_email)
    WHERE rule_id = $9
    RETURNING *
  `, [
    name, description || null, entity_type || null, entity_id || null,
    metric || null, operator || null, threshold_value ?? null, notify_email ?? null,
    rule_id,
  ]);
  return result.rows[0];
};

const deactivateAlertRule = async (rule_id) => {
  const result = await pool.query(`
    UPDATE alert_rules SET is_active = false
    WHERE rule_id = $1
    RETURNING rule_id, name
  `, [rule_id]);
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
      u.first_name || ' ' || u.last_name AS resolved_by_name
    FROM ai_recommendations ar
    LEFT JOIN products      p ON p.product_id   = ar.product_id
    LEFT JOIN raw_materials r ON r.material_id  = ar.material_id
    LEFT JOIN warehouses    w ON w.warehouse_id = ar.warehouse_id
    LEFT JOIN users         u ON u.user_id      = ar.resolved_by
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
  getSystemAlertById,
  acknowledgeAlert,
  resolveAlert,
  getWarehouseOccupancyStatuses,
  findOpenSystemAlert,
  createSystemAlert,
  getAlertRules,
  createAlertRule,
  updateAlertRule,
  deactivateAlertRule,
  getAIRecommendations,
  resolveRecommendation,
};