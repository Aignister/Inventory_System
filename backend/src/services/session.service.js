const pool = require('../config/db');

const TTL_MS = 10 * 1000;
const cache = new Map();

const loadUser = async (userId) => {
  const hit = cache.get(userId);
  if (hit && hit.expires > Date.now()) return hit.user;

  const result = await pool.query(`
    SELECT u.user_id, u.email, u.is_active, u.must_change_password, u.token_version, u.warehouse_id, r.name AS role
    FROM users u JOIN roles r ON r.role_id = u.role_id
    WHERE u.user_id = $1
  `, [userId]);
  const user = result.rows[0] || null;
  cache.set(userId, { user, expires: Date.now() + TTL_MS });
  return user;
};

const invalidateUser = (userId) => cache.delete(userId);

module.exports = { loadUser, invalidateUser };
