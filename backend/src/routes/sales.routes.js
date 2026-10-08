const router = require('express').Router();
const c      = require('../controllers/sales.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

const sellers = requireRole('ADMIN', 'MANAGER', 'OPERATOR');
const managers = requireRole('ADMIN', 'MANAGER');

router.get('/customers',                c.getCustomers);
router.post('/customers',               managers, c.createCustomer);
router.put('/customers/:id',            managers, c.updateCustomer);
router.patch('/customers/:id/status',   requireRole('ADMIN'), c.setCustomerStatus);

// Órdenes
router.get('/',                         c.getOrders);
router.post('/',                        sellers, c.createOrder);
router.get('/:id',                      c.getOrder);
router.get('/:id/history',              c.getOrderHistory);
router.put('/:id',                      sellers, c.updateOrder);

router.post('/:id/confirm',             managers, c.confirmOrder);
router.post('/:id/ship',                sellers, c.shipOrder);
router.post('/:id/close-pending',       managers, c.closePending);
router.post('/:id/deliver',             managers, c.deliverOrder);
router.post('/:id/cancel',              managers, c.cancelOrder);
router.post('/:id/returns',             managers, c.returnOrder);

module.exports = router;
