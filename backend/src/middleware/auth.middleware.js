const jwt = require('jsonwebtoken');
const { tokenBlacklist } = require('../controllers/auth.controller');

const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      error: 'Acceso denegado — token no proporcionado',
    });
  }

  if (tokenBlacklist.has(token)) {
    return res.status(401).json({
      error: 'Token invalido — sesion cerrada',
    });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).json({
        error: err.name === 'TokenExpiredError'
          ? 'Token expirado — inicia sesion nuevamente'
          : 'Token invalido',
      });
    }
    req.user = decoded;
    next();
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