const pool = require('../config/db');

const findUserByEmail = async (email) => {
  const query = `
    SELECT
      u.user_id,
      u.email,
      u.password_hash,
      u.first_name,
      u.last_name,
      u.is_active,
      u.warehouse_id,
      r.name AS role
    FROM users u
    JOIN roles r ON r.role_id = u.role_id
    WHERE u.email = $1
  `;
  const result = await pool.query(query, [email]);
  return result.rows[0];
};

const findUserById = async (user_id) => {
  const query = `
    SELECT
      u.user_id,
      u.email,
      u.first_name,
      u.last_name,
      u.is_active,
      u.warehouse_id,
      r.name AS role
    FROM users u
    JOIN roles r ON r.role_id = u.role_id
    WHERE u.user_id = $1
  `;
  const result = await pool.query(query, [user_id]);
  return result.rows[0];
};

const updateLastLogin = async (user_id) => {
  const query = `
    UPDATE users
    SET last_login_at = NOW()
    WHERE user_id = $1
  `;
  await pool.query(query, [user_id]);
};

module.exports = {
  findUserByEmail,
  findUserById,
  updateLastLogin,
};