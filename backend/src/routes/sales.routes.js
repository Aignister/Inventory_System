const router = require('express').Router();
const c      = require('../controllers/sales.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/customers',        c.getCustomers);
router.post('/customers',       requireRole('ADMIN', 'MANAGER'), c.createCustomer);
router.put('/customers/:id',    requireRole('ADMIN', 'MANAGER'), c.updateCustomer);
router.delete('/customers/:id', requireRole('ADMIN'), c.deleteCustomer);

router.get('/',                 c.getOrders);
router.post('/',                requireRole('ADMIN', 'MANAGER', 'OPERATOR'), c.createOrder);
router.get('/:id',              c.getOrder);
router.patch('/:id/status',     requireRole('ADMIN', 'MANAGER'), c.updateOrderStatus);

module.exports = router;