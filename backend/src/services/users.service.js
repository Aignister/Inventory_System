const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { assertPasswordPolicy, generateTemporaryPassword } = require('../utils/password');
const { diffFields, logChange } = require('./audit.service');
const { invalidateUser } = require('./session.service');

const BCRYPT_ROUNDS = 12;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FIELDS = [{ key: 'first_name' }, { key: 'last_name' }, { key: 'role' }];

const USER_SELECT = `
  SELECT u.user_id, u.email, u.first_name, u.last_name, u.is_active, u.must_change_password,
         u.last_login_at, u.created_at, r.name AS role, r.role_id
  FROM users u JOIN roles r ON r.role_id = u.role_id
`;

const getRole = async (client, name) => {
  const r = await client.query(`SELECT role_id, name FROM roles WHERE name = $1`, [name]);
  if (!r.rows[0]) throw new AppError(400, 'El rol especificado no existe');
  return r.rows[0];
};

const countActiveAdmins = async (client) => {
  const r = await client.query(`
    SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.role_id = u.role_id WHERE r.name = 'ADMIN' AND u.is_active = true
  `);
  return Number(r.rows[0].n);
};

const audit = (client, user, action, changes, actorId) =>
  logChange(client, { entityType: 'USER', entityId: user.user_id, entityLabel: user.email, action, changes, userId: actorId });

const createUser = async ({ email, first_name, last_name, role }, actorId) => {
  const mail = String(email || '').toLowerCase().trim();
  if (!EMAIL_RE.test(mail)) throw new AppError(400, 'El correo electrónico no es válido');
  if (!first_name || !String(first_name).trim() || !last_name || !String(last_name).trim()) {
    throw new AppError(400, 'Nombre y apellido son requeridos');
  }

  return withTransaction(async (client) => {
    const roleRow = await getRole(client, role);
    const dup = await client.query(`SELECT 1 FROM users WHERE email = $1`, [mail]);
    if (dup.rows[0]) throw new AppError(409, 'Ya existe un usuario con ese correo');

    const temporary = generateTemporaryPassword();
    const hash = await bcrypt.hash(temporary, BCRYPT_ROUNDS);
    const r = await client.query(`
      INSERT INTO users (user_id, role_id, email, password_hash, first_name, last_name, must_change_password)
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, true)
      RETURNING user_id, email
    `, [roleRow.role_id, mail, hash, String(first_name).trim(), String(last_name).trim()]);
    const created = r.rows[0];

    await audit(client, created, 'CREATE', {
      first_name: { old: null, new: String(first_name).trim() }, last_name: { old: null, new: String(last_name).trim() },
      role: { old: null, new: roleRow.name },
    }, actorId);
    return { user_id: created.user_id, temporary_password: temporary };
  });
};

const updateUser = async (id, data, actorId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`${USER_SELECT} WHERE u.user_id = $1::uuid FOR UPDATE OF u`, [id]);
    const before = cur.rows[0];
    if (!before) return null;

    const merged = { ...before };
    for (const key of ['first_name', 'last_name']) if (data[key] !== undefined) merged[key] = data[key];
    if (!merged.first_name || !String(merged.first_name).trim() || !merged.last_name || !String(merged.last_name).trim()) {
      throw new AppError(400, 'Nombre y apellido son requeridos');
    }

    let roleRow = { role_id: before.role_id, name: before.role };
    if (data.role !== undefined && data.role !== before.role) {
      roleRow = await getRole(client, data.role);
      if (before.role === 'ADMIN') {
        if (id === actorId) throw new AppError(409, 'No puedes quitarte a ti mismo el rol de administrador');
        if (before.is_active && (await countActiveAdmins(client)) <= 1) {
          throw new AppError(409, 'No se puede cambiar el rol del último administrador activo');
        }
      }
    }
    merged.role = roleRow.name;

    await client.query(
      `UPDATE users SET first_name = $1, last_name = $2, role_id = $3, updated_at = NOW() WHERE user_id = $4::uuid`,
      [String(merged.first_name).trim(), String(merged.last_name).trim(), roleRow.role_id, id]);
    invalidateUser(id);

    const changes = diffFields(before, merged, FIELDS);
    if (Object.keys(changes).length > 0) await audit(client, before, 'UPDATE', changes, actorId);
    return (await client.query(`${USER_SELECT} WHERE u.user_id = $1::uuid`, [id])).rows[0];
  });
};

const setUserActive = async (id, isActive, actorId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`${USER_SELECT} WHERE u.user_id = $1::uuid FOR UPDATE OF u`, [id]);
    const user = cur.rows[0];
    if (!user) return null;
    if (user.is_active === isActive) throw new AppError(400, isActive ? 'El usuario ya está activo' : 'El usuario ya está desactivado');

    if (!isActive) {
      if (id === actorId) throw new AppError(409, 'No puedes desactivar tu propia cuenta');
      if (user.role === 'ADMIN' && (await countActiveAdmins(client)) <= 1) {
        throw new AppError(409, 'No se puede desactivar al último administrador activo');
      }
    }

    await client.query(
      `UPDATE users SET is_active = $2, token_version = token_version + 1, updated_at = NOW() WHERE user_id = $1::uuid`, [id, isActive]);
    invalidateUser(id);
    await audit(client, user, isActive ? 'REACTIVATE' : 'DEACTIVATE', { is_active: { old: !isActive, new: isActive } }, actorId);
    return (await client.query(`${USER_SELECT} WHERE u.user_id = $1::uuid`, [id])).rows[0];
  });
};

const resetPassword = async (id, actorId) => {
  return withTransaction(async (client) => {
    const cur = await client.query(`${USER_SELECT} WHERE u.user_id = $1::uuid FOR UPDATE OF u`, [id]);
    const user = cur.rows[0];
    if (!user) return null;
    if (id === actorId) throw new AppError(409, 'Para cambiar tu propia contraseña usa "Mi cuenta"');

    const temporary = generateTemporaryPassword();
    const hash = await bcrypt.hash(temporary, BCRYPT_ROUNDS);
    await client.query(`
      UPDATE users SET password_hash = $2, must_change_password = true, token_version = token_version + 1, updated_at = NOW()
      WHERE user_id = $1::uuid
    `, [id, hash]);
    invalidateUser(id);
    await audit(client, user, 'UPDATE', { password_reset: { old: null, new: true } }, actorId);
    return { temporary_password: temporary };
  });
};

const changeOwnPassword = async (userId, currentPassword, newPassword) => {
  return withTransaction(async (client) => {
    const r = await client.query(`SELECT user_id, email, password_hash FROM users WHERE user_id = $1::uuid FOR UPDATE`, [userId]);
    const user = r.rows[0];
    if (!user) throw new AppError(404, 'Usuario no encontrado');
    if (!(await bcrypt.compare(String(currentPassword || ''), user.password_hash))) {
      throw new AppError(400, 'La contraseña actual no es correcta');
    }
    assertPasswordPolicy(newPassword, user.email);
    if (await bcrypt.compare(String(newPassword), user.password_hash)) {
      throw new AppError(400, 'La nueva contraseña debe ser distinta a la actual');
    }

    const hash = await bcrypt.hash(String(newPassword), BCRYPT_ROUNDS);
    const upd = await client.query(`
      UPDATE users SET password_hash = $2, must_change_password = false, token_version = token_version + 1, updated_at = NOW()
      WHERE user_id = $1::uuid RETURNING token_version
    `, [userId, hash]);
    invalidateUser(userId);
    await audit(client, user, 'UPDATE', { password_changed: { old: null, new: true } }, userId);
    return { token_version: upd.rows[0].token_version };
  });
};

module.exports = { createUser, updateUser, setUserActive, resetPassword, changeOwnPassword, USER_SELECT };
