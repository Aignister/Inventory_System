const pool = require('../config/db');
const { USER_SELECT } = require('../services/users.service');
const { ROLE_INFO } = require('../constants/roles');

const getUsers = async ({ search, role, includeInactive = true } = {}) => {
  const conditions = [];
  const params = [];
  if (!includeInactive) conditions.push('u.is_active = true');
  if (role) { params.push(role); conditions.push(`r.name = $${params.length}`); }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(u.email ILIKE $${params.length} OR u.first_name ILIKE $${params.length} OR u.last_name ILIKE $${params.length}
                      OR (u.first_name || ' ' || u.last_name) ILIKE $${params.length})`);
  }
  const result = await pool.query(`
    ${USER_SELECT}
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY u.is_active DESC, u.first_name, u.last_name
  `, params);
  return result.rows;
};

const getUserById = async (id) => {
  const result = await pool.query(`${USER_SELECT} WHERE u.user_id = $1::uuid`, [id]);
  return result.rows[0];
};

// Roles con su descripción de permisos y cuántos usuarios activos tiene cada uno.
const getRoles = async () => {
  const result = await pool.query(`
    SELECT r.role_id, r.name, COUNT(u.user_id) FILTER (WHERE u.is_active) AS active_users
    FROM roles r LEFT JOIN users u ON u.role_id = r.role_id
    GROUP BY r.role_id, r.name
  `);
  const order = Object.keys(ROLE_INFO);
  return result.rows
    .filter((r) => ROLE_INFO[r.name])
    .map((r) => ({ ...r, active_users: Number(r.active_users), label: ROLE_INFO[r.name].label, summary: ROLE_INFO[r.name].summary }))
    .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
};

module.exports = { getUsers, getUserById, getRoles };
