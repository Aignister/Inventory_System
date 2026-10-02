const router = require('express').Router();
const c      = require('../controllers/movements.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/types', c.getMovementTypes);
router.get('/',      c.getMovements);

router.post('/', requireRole('ADMIN', 'MANAGER', 'OPERATOR'), (req, res, next) => {
  if (req.body.movement_type === 'ADJUSTMENT') {
    return requireRole('ADMIN', 'MANAGER')(req, res, next);
  }
  next();
}, c.createMovement);

module.exports = router;