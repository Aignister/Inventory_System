const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { findUserByEmail, findUserById, updateLastLogin, } = require('../queries/auth.queries');

const tokenBlacklist = new Set();

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        error: 'Email y contraseña son requeridos',
      });
    }

    const user = await findUserByEmail(email.toLowerCase().trim());

    if (!user) {
      return res.status(401).json({
        error: 'Credenciales incorrectas',
      });
    }

    if (!user.is_active) {
      return res.status(401).json({
        error: 'Cuenta desactivada — contacta al administrador',
      });
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatch) {
      return res.status(401).json({
        error: 'Credenciales incorrectas',
      });
    }

    const token = jwt.sign(
      {
        user_id:      user.user_id,
        email:        user.email,
        role:         user.role,
        warehouse_id: user.warehouse_id,
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
    );

    await updateLastLogin(user.user_id);

    return res.status(200).json({
      message: 'Login exitoso',
      token,
      user: {
        user_id:      user.user_id,
        email:        user.email,
        first_name:   user.first_name,
        last_name:    user.last_name,
        role:         user.role,
        warehouse_id: user.warehouse_id,
      },
    });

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

    return res.status(200).json({ user });

  } catch (err) {
    console.error('Error en me:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

module.exports = { login, logout, me, tokenBlacklist };