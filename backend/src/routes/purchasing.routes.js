const router = require('express').Router();
const c      = require('../controllers/purchasing.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

const receivers = requireRole('ADMIN', 'MANAGER', 'OPERATOR');
const managers  = requireRole('ADMIN', 'MANAGER');

router.get('/suggestions',        c.getSuggestions);

router.get('/',                   c.getOrders);
router.post('/',                  managers, c.createOrder);
router.get('/:id',                c.getOrder);
router.get('/:id/history',        c.getOrderHistory);
router.put('/:id',                managers, c.updateOrder);

router.post('/:id/send',          managers, c.sendOrder);
router.post('/:id/receive',       receivers, c.receiveOrder);
router.post('/:id/close-pending', managers, c.closePending);
router.post('/:id/cancel',        managers, c.cancelOrder);

module.exports = router;
