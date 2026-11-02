const q = require('../queries/ml.queries');
const ml = require('../services/ml.service');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ITEM_TYPES = ['product', 'material'];
const ABC = ['A', 'B', 'C'];
const XYZ = ['X', 'Y', 'Z'];

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const getStatus = async (req, res) => {
  try {
    const [runs, live, summary] = await Promise.all([q.getLatestRuns(), q.getLiveAccuracy(), q.getInsightsSummary()]);
    res.json({ runs, live_accuracy: live, summary, job: ml.getJob() });
  } catch (err) {
    handleError(res, err, 'Error al obtener el estado del modelo');
  }
};

const getRuns = async (req, res) => {
  try {
    const limit = Math.min(Number.parseInt(req.query.limit, 10) || 20, 100);
    res.json({ runs: await q.getRunHistory(limit) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial de entrenamientos');
  }
};

const retrain = (req, res) => {
  try {
    const job = ml.startTraining({ trigger: 'MANUAL', userId: req.user.user_id });
    res.status(202).json({ job });
  } catch (err) {
    handleError(res, err, 'Error al iniciar el entrenamiento');
  }
};

const getInsights = async (req, res) => {
  try {
    const itemType = req.query.item_type || 'product';
    if (!ITEM_TYPES.includes(itemType)) return res.status(400).json({ error: 'item_type debe ser product o material' });
    const { abc, xyz, risk } = req.query;
    if (abc && !ABC.includes(abc)) return res.status(400).json({ error: 'Clase ABC inválida' });
    if (xyz && !XYZ.includes(xyz)) return res.status(400).json({ error: 'Clase XYZ inválida' });
    if (risk && !q.RISK_FILTERS[risk]) return res.status(400).json({ error: 'Filtro de riesgo inválido' });
    res.json({ insights: await q.getInsights({ itemType, abc, xyz, risk }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener los indicadores');
  }
};

const getForecast = (itemType) => async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    res.json(await q.getItemForecast(itemType, req.params.id));
  } catch (err) {
    handleError(res, err, 'Error al obtener el pronóstico');
  }
};

module.exports = {
  getStatus, getRuns, retrain, getInsights,
  getProductForecast: getForecast('product'), getMaterialForecast: getForecast('material'),
};
