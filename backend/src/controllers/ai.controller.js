const ai = require('../services/ai.service');
const q = require('../queries/ai.queries');

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const getStatus = async (req, res) => {
  try {
    const [generations, totals] = await Promise.all([q.getGenerations(5), q.getUsageTotals()]);
    res.json({ config: ai.getConfig(), job: ai.getJob(), generations, totals });
  } catch (err) {
    handleError(res, err, 'Error al obtener el estado de la IA');
  }
};

const generate = (req, res) => {
  try {
    res.status(202).json({ job: ai.startGeneration({ trigger: 'MANUAL', userId: req.user.user_id }) });
  } catch (err) {
    handleError(res, err, 'Error al iniciar la generación de recomendaciones');
  }
};

const getGenerations = async (req, res) => {
  try {
    const limit = Math.min(Number.parseInt(req.query.limit, 10) || 10, 50);
    res.json({ generations: await q.getGenerations(limit) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial de generaciones');
  }
};

const ping = async (req, res) => {
  try {
    res.json(await ai.ping());
  } catch (err) {
    handleError(res, err, 'Error al probar la conexión con la IA');
  }
};

module.exports = { getStatus, generate, getGenerations, ping };
