const router = require('express').Router();
const c      = require('../controllers/ai.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/status',        c.getStatus);
router.get('/generations',   c.getGenerations);
router.post('/generate',     requireRole('ADMIN', 'MANAGER'), c.generate);
router.post('/ping',         requireRole('ADMIN'), c.ping);

module.exports = router;
