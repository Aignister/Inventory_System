const jwt = require('jsonwebtoken');
const { tokenBlacklist } = require('../controllers/auth.controller');
const { loadUser } = require('../services/session.service');

const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Acceso denegado — token no proporcionado' });
  }

  if (tokenBlacklist.has(token)) {
    return res.status(401).json({ error: 'Token invalido — sesion cerrada' });
  }

  jwt.verify(token, process.env.JWT_SECRET, async (err, decoded) => {
    if (err) {
      return res.status(401).json({
        error: err.name === 'TokenExpiredError'
          ? 'Token expirado — inicia sesion nuevamente'
          : 'Token invalido',
      });
    }

    try {
      const user = await loadUser(decoded.user_id);
      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Cuenta desactivada o inexistente' });
      }
      if (decoded.tv !== user.token_version) {
        return res.status(401).json({ error: 'Tu sesión ya no es válida — inicia sesión nuevamente' });
      }

      req.user = { user_id: user.user_id, email: user.email, role: user.role, warehouse_id: user.warehouse_id };

      if (user.must_change_password && !req.baseUrl.startsWith('/api/auth')) {
        return res.status(403).json({ error: 'Debes cambiar tu contraseña temporal antes de continuar', code: 'PASSWORD_CHANGE_REQUIRED' });
      }
      next();
    } catch (e) {
      console.error('verifyToken:', e.message);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  });
};

const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Acceso denegado — se requiere rol: ${roles.join(' o ')}`,
      });
    }
    next();
  };
};

module.exports = { verifyToken, requireRole };
