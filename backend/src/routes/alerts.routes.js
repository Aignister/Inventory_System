const router = require('express').Router();
const c      = require('../controllers/alerts.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/',                      c.getAlerts);
router.patch('/:id/acknowledge',     c.acknowledgeAlert);

router.get('/rules',                 c.getAlertRules);
router.post('/rules',                requireRole('ADMIN', 'MANAGER'), c.createAlertRule);
router.put('/rules/:id',             requireRole('ADMIN', 'MANAGER'), c.updateAlertRule);
router.delete('/rules/:id',          requireRole('ADMIN'), c.deactivateAlertRule);

router.get('/recommendations',       c.getRecommendations);
router.patch('/recommendations/:id', requireRole('ADMIN', 'MANAGER'), c.resolveRecommendation);

module.exports = router;