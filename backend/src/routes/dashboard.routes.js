const router = require('express').Router();
const { verifyToken } = require('../middleware/auth.middleware');
const q = require('../queries/dashboard.queries');

router.use(verifyToken);

const ALLOWED_PERIODS = [7, 30, 90];

router.get('/overview', async (req, res) => {
  try {
    const days = req.query.days === undefined ? 30 : Number(req.query.days);
    if (!ALLOWED_PERIODS.includes(days)) {
      return res.status(400).json({ error: `days debe ser uno de: ${ALLOWED_PERIODS.join(', ')}` });
    }
    res.json(await q.getOverview({ days }));
  } catch (err) {
    console.error('dashboard overview:', err.message);
    res.status(500).json({ error: 'Error al obtener el resumen del tablero' });
  }
});

module.exports = router;
