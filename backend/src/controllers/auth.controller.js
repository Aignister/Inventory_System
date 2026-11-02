const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { findUserByEmail, findUserById, updateLastLogin } = require('../queries/auth.queries');
const { changeOwnPassword } = require('../services/users.service');
const { registerFailure, clearFailures } = require('../middleware/loginLimiter');

const tokenBlacklist = new Set();

const signToken = (user) => jwt.sign(
  {
    user_id:      user.user_id,
    email:        user.email,
    role:         user.role,
    warehouse_id: user.warehouse_id,
    tv:           user.token_version,
  },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
);

const publicUser = (user) => ({
  user_id:              user.user_id,
  email:                user.email,
  first_name:           user.first_name,
  last_name:            user.last_name,
  role:                 user.role,
  warehouse_id:         user.warehouse_id,
  must_change_password: user.must_change_password,
});

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son requeridos' });
    }

    const user = await findUserByEmail(String(email).toLowerCase().trim());

    const passwordMatch = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!user || !passwordMatch) {
      registerFailure(req);
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    if (!user.is_active) {
      return res.status(401).json({ error: 'Cuenta desactivada — contacta al administrador' });
    }

    clearFailures(req);
    await updateLastLogin(user.user_id);

    return res.status(200).json({ message: 'Login exitoso', token: signToken(user), user: publicUser(user) });

  } catch (err) {
    console.error('Error en login:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

const logout = async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token) {
      tokenBlacklist.add(token);
    }

    return res.status(200).json({ message: 'Sesion cerrada correctamente' });

  } catch (err) {
    console.error('Error en logout:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

const me = async (req, res) => {
  try {
    const user = await findUserById(req.user.user_id);

    if (!user) {
      return res.status(404).json({ error: 'Usuario no encontrado' });
    }

    return res.status(200).json({ user: publicUser(user) });

  } catch (err) {
    console.error('Error en me:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

const changePassword = async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'La contraseña actual y la nueva son requeridas' });
    }

    await changeOwnPassword(req.user.user_id, current_password, new_password);

    const authHeader = req.headers['authorization'];
    const oldToken = authHeader && authHeader.split(' ')[1];
    if (oldToken) tokenBlacklist.add(oldToken);

    const user = await findUserById(req.user.user_id);
    return res.status(200).json({ message: 'Contraseña actualizada', token: signToken(user), user: publicUser(user) });

  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('Error en changePassword:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

module.exports = { login, logout, me, changePassword, tokenBlacklist };
