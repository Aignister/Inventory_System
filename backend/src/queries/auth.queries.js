const pool = require('../config/db');

const USER_COLUMNS = `
  u.user_id,
  u.email,
  u.first_name,
  u.last_name,
  u.is_active,
  u.warehouse_id,
  u.must_change_password,
  u.token_version,
  r.name AS role
`;

const findUserByEmail = async (email) => {
  const result = await pool.query(`
    SELECT ${USER_COLUMNS}, u.password_hash
    FROM users u
    JOIN roles r ON r.role_id = u.role_id
    WHERE u.email = $1
  `, [email]);
  return result.rows[0];
};

const findUserById = async (user_id) => {
  const result = await pool.query(`
    SELECT ${USER_COLUMNS}
    FROM users u
    JOIN roles r ON r.role_id = u.role_id
    WHERE u.user_id = $1
  `, [user_id]);
  return result.rows[0];
};

const updateLastLogin = async (user_id) => {
  await pool.query(`UPDATE users SET last_login_at = NOW() WHERE user_id = $1`, [user_id]);
};

module.exports = {
  findUserByEmail,
  findUserById,
  updateLastLogin,
};
