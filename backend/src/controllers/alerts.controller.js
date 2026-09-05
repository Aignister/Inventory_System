const q = require('../queries/alerts.queries');

const getAlerts = async (req, res) => {
  try {
    const { status, severity, limit } = req.query;
    const alerts = await q.getSystemAlerts({ status, severity, limit: parseInt(limit) || 50 });
    res.json({ alerts, total: alerts.length });
  } catch (err) {
    console.error('getAlerts:', err.message);
    res.status(500).json({ error: 'Error al obtener alertas' });
  }
};

const acknowledgeAlert = async (req, res) => {
  try {
    const alert = await q.acknowledgeAlert(req.params.id, req.user.user_id);
    if (!alert) return res.status(404).json({ error: 'Alerta no encontrada' });
    res.json({ message: 'Alerta marcada como atendida', alert });
  } catch (err) {
    console.error('acknowledgeAlert:', err.message);
    res.status(500).json({ error: 'Error al actualizar alerta' });
  }
};

const getAlertRules = async (req, res) => {
  try {
    const rules = await q.getAlertRules(req.user.user_id);
    res.json({ rules });
  } catch (err) {
    console.error('getAlertRules:', err.message);
    res.status(500).json({ error: 'Error al obtener reglas' });
  }
};

const createAlertRule = async (req, res) => {
  try {
    const { name, entity_type, metric, operator, threshold_value } = req.body;
    if (!name || !entity_type || !metric || !operator || threshold_value === undefined) {
      return res.status(400).json({
        error: 'name, entity_type, metric, operator y threshold_value son requeridos',
      });
    }
    const rule = await q.createAlertRule(req.body, req.user.user_id);
    res.status(201).json({ message: 'Regla de alerta creada', rule });
  } catch (err) {
    console.error('createAlertRule:', err.message);
    res.status(500).json({ error: 'Error al crear regla' });
  }
};

const getRecommendations = async (req, res) => {
  try {
    const { status } = req.query;
    const recommendations = await q.getAIRecommendations({ status: status || 'PENDING' });
    res.json({ recommendations, total: recommendations.length });
  } catch (err) {
    console.error('getRecommendations:', err.message);
    res.status(500).json({ error: 'Error al obtener recomendaciones' });
  }
};

const resolveRecommendation = async (req, res) => {
  try {
    const { status, resolution_notes } = req.body;
    const VALID = ['ACCEPTED', 'REJECTED', 'IGNORED'];
    if (!status || !VALID.includes(status)) {
      return res.status(400).json({ error: `Estado invalido. Validos: ${VALID.join(', ')}` });
    }
    const rec = await q.resolveRecommendation(
      req.params.id, { status, resolution_notes }, req.user.user_id
    );
    if (!rec) return res.status(404).json({ error: 'Recomendacion no encontrada' });
    res.json({ message: `Recomendacion marcada como ${status}`, recommendation: rec });
  } catch (err) {
    console.error('resolveRecommendation:', err.message);
    res.status(500).json({ error: 'Error al resolver recomendacion' });
  }
};

module.exports = {
  getAlerts, acknowledgeAlert,
  getAlertRules, createAlertRule,
  getRecommendations, resolveRecommendation,
};