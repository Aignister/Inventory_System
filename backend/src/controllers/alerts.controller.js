const q = require('../queries/alerts.queries');
const rulesService = require('../services/alertRules.service');
const engine = require('../services/alert.service');
const { getHistory } = require('../services/audit.service');
const { expireStale } = require('../queries/ai.queries');
const recActions = require('../services/recommendationActions.service');
const { ALERT_TYPES, SEVERITIES, ENTITY_METRICS, OPERATORS, IDLE_DAYS, OVERSTOCK_FACTOR } = require('../constants/alerts');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['OPEN', 'PENDING', 'ACKNOWLEDGED', 'RESOLVED'];

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '22003') return res.status(400).json({ error: 'El valor umbral excede el máximo permitido' });
  if (err.code === '23514') return res.status(400).json({ error: 'Alguno de los valores no es válido (revisa tipo, métrica, operador y severidad)' });
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const bad = (res, message) => { res.status(400).json({ error: message }); return false; };

const parseFilters = (query, res) => {
  const f = {};
  if (query.status) { if (!STATUSES.includes(query.status)) return bad(res, 'Estado inválido'); f.status = query.status; }
  if (query.severity) { if (!SEVERITIES.includes(query.severity)) return bad(res, 'Severidad inválida'); f.severity = query.severity; }
  if (query.alert_type) { if (!ALERT_TYPES.includes(query.alert_type)) return bad(res, 'Tipo de alerta inválido'); f.alert_type = query.alert_type; }
  if (query.entity_type) f.entity_type = query.entity_type;
  if (query.warehouse_id) { if (!UUID_RE.test(query.warehouse_id)) return bad(res, 'warehouse_id no es válido'); f.warehouse_id = query.warehouse_id; }
  for (const key of ['date_from', 'date_to']) {
    if (query[key]) { if (!DATE_RE.test(query[key])) return bad(res, `${key} debe tener formato AAAA-MM-DD`); f[key] = query[key]; }
  }
  if (query.search && query.search.trim()) f.search = query.search.trim();
  return f;
};

const getAlerts = async (req, res) => {
  try {
    const filters = parseFilters(req.query, res);
    if (!filters) return;
    const pageSize = Math.min(Math.max(parseInt(req.query.page_size) || 25, 1), 100);
    const page = Math.max(parseInt(req.query.page) || 1, 1);

    const [list, summary] = await Promise.all([
      q.getAlerts(filters, { limit: pageSize, offset: (page - 1) * pageSize }),
      q.getAlertSummary(),
    ]);
    res.json({ ...list, summary, page, page_size: pageSize });
  } catch (err) {
    handleError(res, err, 'Error al obtener alertas');
  }
};

const getAlertSummary = async (req, res) => {
  try {
    res.json({ summary: await q.getAlertSummary() });
  } catch (err) {
    handleError(res, err, 'Error al obtener el resumen de alertas');
  }
};

const acknowledgeAlert = async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    const updated = await q.acknowledgeAlerts([req.params.id], req.user.user_id);
    if (updated.length === 0) {
      const existing = await q.getSystemAlertById(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Alerta no encontrada' });
      return res.status(409).json({
        error: existing.status === 'RESOLVED'
          ? 'Esta alerta ya se resolvió automáticamente (la condición ya no persiste)'
          : 'Esta alerta ya fue atendida',
      });
    }
    res.json({ message: 'Alerta marcada como atendida' });
  } catch (err) {
    handleError(res, err, 'Error al actualizar alerta');
  }
};

const acknowledgeMany = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.alert_ids) ? req.body.alert_ids : [];
    if (ids.length === 0 || ids.length > 200 || !ids.every((id) => UUID_RE.test(id))) {
      return res.status(400).json({ error: 'alert_ids debe ser una lista de 1 a 200 identificadores válidos' });
    }
    const updated = await q.acknowledgeAlerts(ids, req.user.user_id);
    res.json({ message: `${updated.length} alerta(s) atendida(s)`, acknowledged: updated.length });
  } catch (err) {
    handleError(res, err, 'Error al atender las alertas');
  }
};

const evaluateNow = async (req, res) => {
  try {
    const result = await engine.evaluateAll();
    res.json({ message: 'Evaluación completada', result });
  } catch (err) {
    handleError(res, err, 'Error al evaluar las alertas');
  }
};

const getRulesMeta = async (req, res) => {
  try {
    res.json({
      entities: Object.fromEntries(Object.entries(ENTITY_METRICS).map(([k, m]) => [k, Object.entries(m).map(([value, label]) => ({ value, label }))])),
      operators: OPERATORS,
      severities: SEVERITIES,
      targets: await rulesService.getRuleTargets(),
      automatic: { idle_days: IDLE_DAYS, overstock_factor: OVERSTOCK_FACTOR },
    });
  } catch (err) {
    handleError(res, err, 'Error al obtener las opciones de reglas');
  }
};

const getAlertRules = async (req, res) => {
  try {
    res.json({ rules: await q.getAlertRules({ includeInactive: req.query.include_inactive === 'true' }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener reglas');
  }
};

const createAlertRule = async (req, res) => {
  try {
    const created = await rulesService.createRule(req.body, req.user.user_id);
    res.status(201).json({ message: 'Regla de alerta creada', rule: await q.getAlertRuleById(created.rule_id) });
  } catch (err) {
    handleError(res, err, 'Error al crear regla');
  }
};

const updateAlertRule = async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    const updated = await rulesService.updateRule(req.params.id, req.body, req.user.user_id);
    if (!updated) return res.status(404).json({ error: 'Regla no encontrada' });
    res.json({ message: 'Regla actualizada', rule: await q.getAlertRuleById(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al actualizar regla');
  }
};

const setAlertRuleStatus = async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    const rule = await rulesService.setRuleActive(req.params.id, is_active, req.user.user_id);
    if (!rule) return res.status(404).json({ error: 'Regla no encontrada' });
    res.json({ message: is_active ? 'Regla activada' : 'Regla desactivada', rule: await q.getAlertRuleById(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado de la regla');
  }
};

const getAlertRuleHistory = async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    res.json({ history: await getHistory('ALERT_RULE', req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial de la regla');
  }
};

const getRecommendations = async (req, res) => {
  try {
    await expireStale();
    const recommendations = await q.getAIRecommendations({ status: req.query.status || 'PENDING' });
    res.json({ recommendations, total: recommendations.length });
  } catch (err) {
    handleError(res, err, 'Error al obtener recomendaciones');
  }
};

const resolveRecommendation = async (req, res) => {
  try {
    const { status, resolution_notes } = req.body;
    // Aceptar ejecuta la acción de la recomendación: va por POST /recommendations/:id/accept.
    const VALID = ['REJECTED', 'IGNORED'];
    if (!status || !VALID.includes(status)) {
      return res.status(400).json({ error: `Estado inválido. Válidos: ${VALID.join(', ')} (para aceptar usa /accept)` });
    }
    const rec = await q.resolveRecommendation(req.params.id, { status, resolution_notes }, req.user.user_id);
    if (!rec) return res.status(404).json({ error: 'Recomendación no encontrada o ya atendida' });
    res.json({ message: `Recomendación marcada como ${status}`, recommendation: rec });
  } catch (err) {
    handleError(res, err, 'Error al resolver recomendación');
  }
};

const acceptRecommendation = async (req, res) => {
  try {
    const rec = await recActions.acceptRecommendation(req.params.id, req.body || {}, req.user.user_id);
    engine.requestEvaluation(0);
    res.json({ message: rec.resolution_notes, recommendation: rec });
  } catch (err) {
    handleError(res, err, 'Error al aceptar la recomendación');
  }
};

module.exports = {
  getAlerts, getAlertSummary, acknowledgeAlert, acknowledgeMany, evaluateNow,
  getRulesMeta, getAlertRules, createAlertRule, updateAlertRule, setAlertRuleStatus, getAlertRuleHistory,
  getRecommendations, resolveRecommendation, acceptRecommendation,
};
