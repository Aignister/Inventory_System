const router = require('express').Router();
const c      = require('../controllers/alerts.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

const managers = requireRole('ADMIN', 'MANAGER');

router.get('/',                       c.getAlerts);
router.get('/summary',                c.getAlertSummary);
router.post('/acknowledge',           c.acknowledgeMany);
router.post('/evaluate',              managers, c.evaluateNow);

router.get('/rules/meta',             c.getRulesMeta);
router.get('/rules',                  c.getAlertRules);
router.post('/rules',                 managers, c.createAlertRule);
router.put('/rules/:id',              managers, c.updateAlertRule);
router.patch('/rules/:id/status',     managers, c.setAlertRuleStatus);
router.get('/rules/:id/history',      c.getAlertRuleHistory);

router.get('/recommendations',        c.getRecommendations);
router.patch('/recommendations/:id',  managers, c.resolveRecommendation);
router.post('/recommendations/:id/accept', managers, c.acceptRecommendation);

router.patch('/:id/acknowledge',      c.acknowledgeAlert);

module.exports = router;
