const router = require('express').Router();
const c      = require('../controllers/movements.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/types',  c.getMovementTypes);
router.get('/export', c.exportMovements);
router.get('/',       c.getMovements);
router.get('/:id',    c.getMovement);

router.post('/transfer', requireRole('ADMIN', 'MANAGER', 'OPERATOR'), c.createTransfer);
router.post('/production', requireRole('ADMIN', 'MANAGER', 'OPERATOR'), c.createProduction);

router.post('/', requireRole('ADMIN', 'MANAGER', 'OPERATOR'), (req, res, next) => {
  if (String(req.body.movement_type).startsWith('ADJUSTMENT')) {
    return requireRole('ADMIN', 'MANAGER')(req, res, next);
  }
  next();
}, c.createMovement);

module.exports = router;