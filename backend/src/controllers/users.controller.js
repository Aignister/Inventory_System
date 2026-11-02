const q = require('../queries/users.queries');
const service = require('../services/users.service');
const { getHistory } = require('../services/audit.service');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'Ya existe un usuario con ese correo' });
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const validId = (req, res) => {
  if (!UUID_RE.test(req.params.id)) { res.status(400).json({ error: 'Identificador inválido' }); return false; }
  return true;
};

const noStore = (res) => res.setHeader('Cache-Control', 'no-store');

const getUsers = async (req, res) => {
  try {
    res.json({ users: await q.getUsers({ search: req.query.search, role: req.query.role }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener usuarios');
  }
};

const getRoles = async (req, res) => {
  try {
    res.json({ roles: await q.getRoles() });
  } catch (err) {
    handleError(res, err, 'Error al obtener roles');
  }
};

const getUser = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const user = await q.getUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ user });
  } catch (err) {
    handleError(res, err, 'Error al obtener usuario');
  }
};

const createUser = async (req, res) => {
  try {
    const created = await service.createUser(req.body, req.user.user_id);
    noStore(res);
    res.status(201).json({
      message: 'Usuario creado. Entrega la contraseña temporal: no se volverá a mostrar.',
      user: await q.getUserById(created.user_id),
      temporary_password: created.temporary_password,
    });
  } catch (err) {
    handleError(res, err, 'Error al crear usuario');
  }
};

const updateUser = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const user = await service.updateUser(req.params.id, req.body, req.user.user_id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: 'Usuario actualizado', user });
  } catch (err) {
    handleError(res, err, 'Error al actualizar usuario');
  }
};

const setUserStatus = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    const user = await service.setUserActive(req.params.id, is_active, req.user.user_id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ message: is_active ? 'Usuario reactivado' : 'Usuario desactivado: sus sesiones se cerraron', user });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del usuario');
  }
};

const resetPassword = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    const result = await service.resetPassword(req.params.id, req.user.user_id);
    if (!result) return res.status(404).json({ error: 'Usuario no encontrado' });
    noStore(res);
    res.json({ message: 'Contraseña restablecida. Entrega la nueva contraseña temporal: no se volverá a mostrar.', temporary_password: result.temporary_password });
  } catch (err) {
    handleError(res, err, 'Error al restablecer la contraseña');
  }
};

const getUserHistory = async (req, res) => {
  try {
    if (!validId(req, res)) return;
    res.json({ history: await getHistory('USER', req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial del usuario');
  }
};

module.exports = { getUsers, getRoles, getUser, createUser, updateUser, setUserStatus, resetPassword, getUserHistory };
