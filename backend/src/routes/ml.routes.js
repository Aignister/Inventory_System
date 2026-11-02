const router = require('express').Router();
const c      = require('../controllers/ml.controller');
const { verifyToken, requireRole } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/status',                   c.getStatus);
router.get('/runs',                     c.getRuns);
router.post('/retrain',                 requireRole('ADMIN'), c.retrain);
router.get('/insights',                 c.getInsights);
router.get('/forecast/product/:id',     c.getProductForecast);
router.get('/forecast/material/:id',    c.getMaterialForecast);

module.exports = router;
