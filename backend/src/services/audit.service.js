const pool = require('../config/db');

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

const normalize = (v, type) => {
  if (isBlank(v)) return null;
  if (type === 'number') return Number(v);
  if (type === 'bool') return v === true || v === 'true';
  return String(v).trim();
};

const diffFields = (before, after, specs) => {
  const changes = {};
  for (const { key, type = 'text' } of specs) {
    const oldV = normalize(before[key], type);
    const newV = normalize(after[key], type);
    if (oldV !== newV) changes[key] = { old: oldV, new: newV };
  }
  return changes;
};

const logChange = async (client, { entityType, entityId, entityLabel, action, changes = {}, userId }) => {
  await client.query(`
    INSERT INTO audit_log (entity_type, entity_id, entity_label, action, changes, changed_by)
    VALUES ($1, $2::uuid, $3, $4, $5::jsonb, $6)
  `, [entityType, entityId, entityLabel || null, action, JSON.stringify(changes), userId || null]);
};

const getHistory = async (entityType, entityId, { limit = 100 } = {}) => {
  const result = await pool.query(`
    SELECT
      a.log_id, a.action, a.changes, a.entity_label, a.changed_at,
      u.first_name || ' ' || u.last_name AS changed_by_name
    FROM audit_log a
    LEFT JOIN users u ON u.user_id = a.changed_by
    WHERE a.entity_type = $1 AND a.entity_id = $2::uuid
    ORDER BY a.changed_at DESC, a.log_id
    LIMIT $3
  `, [entityType, entityId, limit]);
  return result.rows;
};

module.exports = { diffFields, logChange, getHistory };
