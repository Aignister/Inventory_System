const router = require('express').Router();
const c      = require('../controllers/warehouses.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/',               c.getWarehouses);
router.post('/',              requireRole('ADMIN'), c.createWarehouse);
router.get('/:id',            c.getWarehouse);
router.put('/:id',            requireRole('ADMIN'), c.updateWarehouse);
router.patch('/:id/status',   requireRole('ADMIN'), c.setWarehouseStatus);
router.get('/:id/stock',      c.getWarehouseStock);
router.put('/:id/thresholds', requireRole('ADMIN', 'MANAGER'), c.updateThresholds);

module.exports = router;