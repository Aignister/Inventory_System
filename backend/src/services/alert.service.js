const pool = require('../config/db');
const { withTransaction } = require('../utils/transaction');
const { ENTITY_METRICS, OPERATORS, IDLE_DAYS, OVERSTOCK_FACTOR } = require('../constants/alerts');
const { STOCKOUT_ALERT, ROP_LOW, ROP_HIGH, INSIGHT_MAX_AGE_DAYS } = require('../constants/ml');
const { INSIGHTS_RUN } = require('../queries/ml.queries');
const { stockoutRisk, leadTimeDemand } = require('../utils/forecastRisk');

const num = (v) => Number(v ?? 0);
const fmt = (v) => num(v).toLocaleString('es-MX', { maximumFractionDigits: 2 });

const loadProducts = async () => (await pool.query(`
  SELECT p.product_id AS id, p.sku, p.name, p.unit_of_measure, p.reorder_point, p.reorder_quantity, p.lead_time_days,
         p.list_price, p.standard_cost,
         COALESCE(s.total_stock, 0)     AS total_stock,
         COALESCE(s.total_available, 0) AS total_available,
         EXTRACT(DAY FROM NOW() - COALESCE(s.last_exit, s.last_entry)) AS days_idle
  FROM products p
  LEFT JOIN LATERAL (
    SELECT SUM(quantity_on_hand) AS total_stock, SUM(quantity_available) AS total_available,
           MAX(last_exit_at) AS last_exit, MAX(last_entry_at) AS last_entry
    FROM inventory_stock WHERE product_id = p.product_id
  ) s ON true
  WHERE p.is_active = true
`)).rows;

const loadMaterials = async () => (await pool.query(`
  SELECT r.material_id AS id, r.sku, r.name, r.unit_of_measure, r.reorder_point, r.reorder_quantity, r.lead_time_days,
         COALESCE(s.total_stock, 0)     AS total_stock,
         COALESCE(s.total_available, 0) AS total_available,
         EXTRACT(DAY FROM NOW() - COALESCE(m.last_issue, m.last_receipt)) AS days_idle,
         pref.name AS supplier_name, pref.lead_time_days AS supplier_lead_time,
         COALESCE(inc.on_order, 0) AS on_order, inc.next_expected
  FROM raw_materials r
  LEFT JOIN LATERAL (
    SELECT SUM(quantity_on_hand) AS total_stock, SUM(quantity_available) AS total_available
    FROM material_stock WHERE material_id = r.material_id
  ) s ON true
  LEFT JOIN LATERAL (
    SELECT MAX(moved_at) FILTER (WHERE movement_type = 'ISSUE')   AS last_issue,
           MAX(moved_at) FILTER (WHERE movement_type = 'RECEIPT') AS last_receipt
    FROM inventory_movements WHERE material_id = r.material_id
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT sp.name, ms.lead_time_days
    FROM material_suppliers ms JOIN suppliers sp ON sp.supplier_id = ms.supplier_id
    WHERE ms.material_id = r.material_id AND ms.is_preferred = true AND sp.is_active = true
    LIMIT 1
  ) pref ON true
  LEFT JOIN LATERAL (
    SELECT SUM(l.quantity_ordered - l.quantity_received) AS on_order, MIN(po.expected_date) AS next_expected
    FROM purchase_order_lines l JOIN purchase_orders po ON po.order_id = l.order_id
    WHERE l.material_id = r.material_id AND po.status IN ('ORDERED', 'PARTIALLY_RECEIVED')
  ) inc ON true
  WHERE r.is_active = true
`)).rows;

const loadWarehouses = async () => (await pool.query(`SELECT * FROM v_warehouse_occupancy`)).rows;

const loadLateOrders = async () => (await pool.query(`
  SELECT so.order_id, so.order_number, so.promised_date, so.warehouse_id, c.name AS customer_name,
         (CURRENT_DATE - so.promised_date) AS days_late
  FROM sales_orders so JOIN customers c ON c.customer_id = so.customer_id
  WHERE so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED') AND so.promised_date IS NOT NULL AND so.promised_date < CURRENT_DATE
`)).rows;

const loadLatePurchases = async () => (await pool.query(`
  SELECT po.order_id, po.order_number, po.expected_date, po.warehouse_id, s.name AS supplier_name,
         (CURRENT_DATE - po.expected_date) AS days_late
  FROM purchase_orders po JOIN suppliers s ON s.supplier_id = po.supplier_id
  WHERE po.status IN ('ORDERED', 'PARTIALLY_RECEIVED') AND po.expected_date IS NOT NULL AND po.expected_date < CURRENT_DATE
`)).rows;

const loadInsights = async () => {
  const { rows } = await pool.query(`
    WITH r AS (${INSIGHTS_RUN})
    SELECT CASE WHEN product_id IS NOT NULL THEN 'PRODUCT' ELSE 'MATERIAL' END AS kind,
           COALESCE(product_id, material_id) AS id, as_of_date, avg_daily_demand, lead_time_days,
           suggested_safety_stock, suggested_reorder_point
    FROM ml_insights
    WHERE run_id = (SELECT run_id FROM r) AND as_of_date >= CURRENT_DATE - $1::int
  `, [INSIGHT_MAX_AGE_DAYS]);
  return new Map(rows.map((i) => [`${i.kind}:${i.id}`, i]));
};

const pctText = (p) => `${Math.round(p * 100)} %`;

const loadRules = async () => (await pool.query(`SELECT * FROM alert_rules WHERE is_active = true`)).rows;

const candidate = (c) => ({ warehouse_id: null, rule_id: null, details: {}, ...c });

const stockCandidates = (kind, r, insight) => {
  const out = [];
  const isProduct = kind === 'PRODUCT';
  const label = `${r.sku} — ${r.name}`;
  const unit = r.unit_of_measure;
  const rop = num(r.reorder_point);
  const q = num(r.reorder_quantity);
  const stock = num(r.total_stock);
  const avail = num(r.total_available);
  const idle = r.days_idle === null || r.days_idle === undefined ? null : num(r.days_idle);
  const base = { entity_type: kind, entity_id: r.id, entity_label: label };

  const onOrder = isProduct ? 0 : num(r.on_order);
  const suggestion = () => {
    if (onOrder > 0) {
      const eta = r.next_expected ? ` (próxima entrega: ${new Date(r.next_expected).toLocaleDateString('es-MX')})` : '';
      return ` Ya hay ${fmt(onOrder)} ${unit} en camino${eta}.`;
    }
    if (!(q > 0)) return '';
    const lead = isProduct ? num(r.lead_time_days) : (r.supplier_lead_time ?? r.lead_time_days);
    const who = !isProduct && r.supplier_name ? ` a ${r.supplier_name}` : '';
    const when = lead ? ` (entrega estimada: ${lead} días)` : '';
    return ` Se sugiere ${isProduct ? 'producir' : 'comprar'} ${fmt(q)} ${unit}${who}${when}.`;
  };
  const details = { on_order: onOrder, reorder_point: rop, reorder_quantity: q, total_stock: stock, total_available: avail, unit, supplier: r.supplier_name || null };

  let stockAlert = false;
  if (rop > 0 && stock <= 0) {
    stockAlert = true;
    out.push(candidate({
      ...base, dedupe_key: `OUT_OF_STOCK:${kind}:${r.id}`, alert_type: 'OUT_OF_STOCK', severity: 'CRITICAL',
      title: `${label}: sin existencias`,
      message: `No hay existencias (punto de reorden: ${fmt(rop)} ${unit}).${suggestion()}`,
      metric_value: 0, threshold_value: rop, details,
    }));
  } else if (rop > 0 && avail <= rop && avail + onOrder <= rop) {
    stockAlert = true;
    out.push(candidate({
      ...base, dedupe_key: `LOW_STOCK:${kind}:${r.id}`, alert_type: 'LOW_STOCK', severity: 'WARNING',
      title: `${label}: stock bajo`,
      message: `Disponible ${fmt(avail)} ${unit}, en o por debajo del punto de reorden (${fmt(rop)}).${suggestion()}`,
      metric_value: avail, threshold_value: rop, details,
    }));
  }

  const overstockLimit = rop + OVERSTOCK_FACTOR * q;
  if (q > 0 && stock > overstockLimit) {
    out.push(candidate({
      ...base, dedupe_key: `OVERSTOCK:${kind}:${r.id}`, alert_type: 'OVERSTOCK', severity: 'INFO',
      title: `${label}: sobrestock`,
      message: `Existencia de ${fmt(stock)} ${unit}, por encima de ${fmt(overstockLimit)} (punto de reorden + ${OVERSTOCK_FACTOR} × cantidad de reorden). Conviene frenar la ${isProduct ? 'producción' : 'compra'}.`,
      metric_value: stock, threshold_value: overstockLimit, details,
    }));
  }

  if (insight) out.push(...forecastCandidates({ kind, base, label, unit, rop, avail, onOrder, stockAlert, suggestion, details, insight }));

  if (stock > 0 && idle !== null && idle > IDLE_DAYS) {
    out.push(candidate({
      ...base, dedupe_key: `SLOW_MOVING:${kind}:${r.id}`, alert_type: 'SLOW_MOVING', severity: 'INFO',
      title: `${label}: sin rotación`,
      message: `Sin ${isProduct ? 'salidas' : 'consumo'} desde hace ${fmt(idle)} días y con ${fmt(stock)} ${unit} en existencia.`,
      metric_value: idle, threshold_value: IDLE_DAYS, details,
    }));
  }
  return out;
};

// Alertas que dependen del pronóstico de demanda del modelo de ML.
const forecastCandidates = ({ kind, base, label, unit, rop, avail, onOrder, stockAlert, suggestion, details, insight }) => {
  const out = [];
  const mu = num(insight.avg_daily_demand);
  const lead = num(insight.lead_time_days);
  const suggested = num(insight.suggested_reorder_point);
  const position = avail + onOrder;
  const mlDetails = {
    ...details, source: 'ML', as_of: insight.as_of_date, avg_daily_demand: mu, lead_time_days: lead,
    suggested_reorder_point: suggested, suggested_safety_stock: num(insight.suggested_safety_stock),
  };

  const risk = stockoutRisk(position, insight);
  if (!stockAlert && mu > 0 && risk >= STOCKOUT_ALERT) {
    const expected = leadTimeDemand(insight);
    const have = onOrder > 0 ? `${fmt(avail)} disponibles + ${fmt(onOrder)} en camino` : `${fmt(avail)} disponibles`;
    out.push(candidate({
      ...base, dedupe_key: `STOCKOUT_RISK:${kind}:${base.entity_id}`, alert_type: 'STOCKOUT_RISK', severity: 'WARNING',
      title: `${label}: riesgo de desabasto del ${pctText(risk)}`,
      message: `Según el pronóstico (${fmt(mu)} ${unit}/día), en los ${fmt(lead)} días que tarda en reponerse se esperan ${fmt(expected)} ${unit} ` +
        `y hay ${have}: ${pctText(risk)} de probabilidad de quedarse sin existencias antes de que llegue un pedido nuevo.${suggestion()}`,
      metric_value: Math.round(risk * 1000) / 10, threshold_value: STOCKOUT_ALERT * 100, details: { ...mlDetails, stockout_risk: risk },
    }));
  }

  const low = rop < ROP_LOW.factor * suggested - ROP_LOW.slack;
  const high = rop > ROP_HIGH.factor * suggested + ROP_HIGH.slack;
  if (low || high) {
    const target = fmt(Math.ceil(suggested));
    out.push(candidate({
      ...base, dedupe_key: `REORDER_REVIEW:${kind}:${base.entity_id}:${low ? 'LOW' : 'HIGH'}`, alert_type: 'REORDER_REVIEW',
      severity: low ? 'WARNING' : 'INFO',
      title: `${label}: punto de reorden ${low ? 'bajo' : 'alto'} para la demanda pronosticada`,
      message: low
        ? `El punto de reorden (${fmt(rop)} ${unit}) está muy por debajo del que sugiere el pronóstico (≈ ${target}: demanda de ${fmt(lead)} días + stock de seguridad al 95 %). Con el actual el pedido sale tarde; conviene subirlo.`
        : `El punto de reorden (${fmt(rop)} ${unit}) está muy por encima del que sugiere el pronóstico (≈ ${target}: demanda de ${fmt(lead)} días + stock de seguridad al 95 %). Se pide antes de lo necesario e inmoviliza capital; conviene bajarlo.`,
      metric_value: rop, threshold_value: suggested, details: mlDetails,
    }));
  }
  return out;
};

const warehouseCandidates = (w) => {
  if (!['WARNING', 'CRITICAL'].includes(w.status)) return [];
  const critical = w.status === 'CRITICAL';
  const threshold = critical ? w.critical_threshold_pct : w.alert_threshold_pct;
  return [candidate({
    dedupe_key: `WAREHOUSE_FULL:${w.warehouse_id}:${w.status}`, alert_type: 'WAREHOUSE_FULL', severity: w.status,
    entity_type: 'WAREHOUSE', entity_id: w.warehouse_id, entity_label: `${w.code} — ${w.name}`, warehouse_id: w.warehouse_id,
    title: `Almacén ${w.code} al ${fmt(w.occupancy_pct)}% de capacidad`,
    message: `El almacén "${w.name}" superó el umbral ${critical ? 'crítico' : 'de alerta'} de ${fmt(threshold)}%. ` +
      `Producto terminado: ${fmt(w.product_volume_m3)} m³ · materia prima: ${fmt(w.material_volume_m3)} m³ de ${fmt(w.capacity_m3)} m³ útiles.`,
    metric_value: w.occupancy_pct, threshold_value: threshold,
    details: { product_volume_m3: num(w.product_volume_m3), material_volume_m3: num(w.material_volume_m3), capacity_m3: num(w.capacity_m3) },
  })];
};

const orderCandidates = (o) => [candidate({
  dedupe_key: `ORDER_LATE:${o.order_id}`, alert_type: 'ORDER_LATE', severity: 'WARNING',
  entity_type: 'SALES_ORDER', entity_id: o.order_id, entity_label: o.order_number, warehouse_id: o.warehouse_id,
  title: `Orden ${o.order_number} atrasada`,
  message: `Estaba prometida para el ${new Date(o.promised_date).toLocaleDateString('es-MX')} y lleva ${num(o.days_late)} día(s) de retraso sin surtirse por completo. Cliente: ${o.customer_name}.`,
  metric_value: num(o.days_late), threshold_value: 0, details: { customer: o.customer_name },
})];

const purchaseCandidates = (o) => [candidate({
  dedupe_key: `PURCHASE_LATE:${o.order_id}`, alert_type: 'PURCHASE_LATE', severity: 'WARNING',
  entity_type: 'PURCHASE_ORDER', entity_id: o.order_id, entity_label: o.order_number, warehouse_id: o.warehouse_id,
  title: `Compra ${o.order_number} atrasada`,
  message: `Se esperaba para el ${new Date(o.expected_date).toLocaleDateString('es-MX')} y lleva ${num(o.days_late)} día(s) de retraso sin recibirse por completo. Proveedor: ${o.supplier_name}.`,
  metric_value: num(o.days_late), threshold_value: 0, details: { supplier: o.supplier_name },
})];

const compare = (value, operator, threshold) => {
  switch (operator) {
    case '>': return value > threshold;
    case '>=': return value >= threshold;
    case '<': return value < threshold;
    case '<=': return value <= threshold;
    case '=': return value === threshold;
    default: return false;
  }
};

const ruleCandidates = (rule, rowsByEntity) => {
  const metrics = ENTITY_METRICS[rule.entity_type];
  if (!metrics || !metrics[rule.metric] || !OPERATORS.includes(rule.operator)) return [];
  const threshold = num(rule.threshold_value);
  const out = [];

  for (const row of rowsByEntity[rule.entity_type] || []) {
    if (rule.entity_id && row.id !== rule.entity_id) continue;
    const raw = row.metrics[rule.metric];
    if (raw === null || raw === undefined) continue;
    const value = num(raw);
    if (!compare(value, rule.operator, threshold)) continue;
    out.push(candidate({
      dedupe_key: `CUSTOM:${rule.rule_id}:${row.id}`, alert_type: 'CUSTOM', severity: rule.severity || 'WARNING',
      entity_type: rule.entity_type, entity_id: row.id, entity_label: row.label, warehouse_id: row.warehouse_id || null,
      rule_id: rule.rule_id, title: `${rule.name}: ${row.label}`,
      message: `${metrics[rule.metric]} = ${fmt(value)} (regla: ${rule.operator} ${fmt(threshold)}).${rule.description ? ` ${rule.description}` : ''}`,
      metric_value: value, threshold_value: threshold, details: { metric: rule.metric, operator: rule.operator },
    }));
  }
  return out;
};

const buildCandidates = async () => {
  const [products, materials, warehouses, lateOrders, latePurchases, rules, insights] = await Promise.all([
    loadProducts(), loadMaterials(), loadWarehouses(), loadLateOrders(), loadLatePurchases(), loadRules(), loadInsights(),
  ]);

  const candidates = [
    ...products.flatMap((p) => stockCandidates('PRODUCT', p, insights.get(`PRODUCT:${p.id}`))),
    ...materials.flatMap((m) => stockCandidates('MATERIAL', m, insights.get(`MATERIAL:${m.id}`))),
    ...warehouses.flatMap(warehouseCandidates),
    ...lateOrders.flatMap(orderCandidates),
    ...latePurchases.flatMap(purchaseCandidates),
  ];

  const rowsByEntity = {
    PRODUCT: products.map((p) => ({
      id: p.id, label: `${p.sku} — ${p.name}`,
      metrics: {
        total_stock: num(p.total_stock), total_available: num(p.total_available),
        days_idle: p.days_idle === null ? null : num(p.days_idle),
        margin_pct: num(p.list_price) > 0 ? ((num(p.list_price) - num(p.standard_cost)) / num(p.list_price)) * 100 : null,
      },
    })),
    MATERIAL: materials.map((m) => ({
      id: m.id, label: `${m.sku} — ${m.name}`,
      metrics: { total_stock: num(m.total_stock), total_available: num(m.total_available), days_idle: m.days_idle === null ? null : num(m.days_idle) },
    })),
    WAREHOUSE: warehouses.map((w) => ({
      id: w.warehouse_id, label: `${w.code} — ${w.name}`, warehouse_id: w.warehouse_id,
      metrics: { occupancy_pct: num(w.occupancy_pct), occupied_volume_m3: num(w.occupied_volume_m3) },
    })),
  };
  for (const rule of rules) candidates.push(...ruleCandidates(rule, rowsByEntity));

  return [...new Map(candidates.map((c) => [c.dedupe_key, c])).values()];
};

const reconcile = async (candidates) => withTransaction(async (client) => {
  await client.query(`
    CREATE TEMP TABLE _cand (
      dedupe_key text PRIMARY KEY, alert_type text, severity text, entity_type text, entity_id uuid,
      entity_label text, warehouse_id uuid, rule_id uuid, title text, message text,
      metric_value numeric, threshold_value numeric, details jsonb
    ) ON COMMIT DROP
  `);
  await client.query(`INSERT INTO _cand SELECT * FROM json_populate_recordset(null::_cand, $1::json)`, [JSON.stringify(candidates)]);

  const resolved = await client.query(`
    UPDATE system_alerts SET status = 'RESOLVED', resolved_at = NOW()
    WHERE status IN ('PENDING', 'ACKNOWLEDGED') AND dedupe_key IS NOT NULL
      AND dedupe_key NOT IN (SELECT dedupe_key FROM _cand)
    RETURNING alert_id
  `);

  const updated = await client.query(`
    UPDATE system_alerts a SET
      title = c.title, message = c.message, metric_value = c.metric_value, threshold_value = c.threshold_value,
      entity_label = c.entity_label, details = c.details
    FROM _cand c
    WHERE a.dedupe_key = c.dedupe_key AND a.status IN ('PENDING', 'ACKNOWLEDGED')
      AND (a.title, a.message, a.metric_value, a.threshold_value) IS DISTINCT FROM (c.title, c.message, c.metric_value, c.threshold_value)
    RETURNING a.alert_id
  `);

  const created = await client.query(`
    INSERT INTO system_alerts (
      alert_id, alert_type, rule_id, severity, entity_type, entity_id, warehouse_id,
      title, message, metric_value, threshold_value, entity_label, details, dedupe_key
    )
    SELECT gen_random_uuid(), c.alert_type, c.rule_id, c.severity, c.entity_type, c.entity_id, c.warehouse_id,
           c.title, c.message, c.metric_value, c.threshold_value, c.entity_label, c.details, c.dedupe_key
    FROM _cand c
    WHERE NOT EXISTS (
      SELECT 1 FROM system_alerts a WHERE a.dedupe_key = c.dedupe_key AND a.status IN ('PENDING', 'ACKNOWLEDGED')
    )
    ON CONFLICT DO NOTHING
    RETURNING alert_id
  `);

  return { created: created.rowCount, resolved: resolved.rowCount, updated: updated.rowCount, active: candidates.length };
});

let running = false;
let rerun = false;
let timer = null;

const evaluateAll = async () => {
  if (running) { rerun = true; return null; }
  running = true;
  try {
    const result = await reconcile(await buildCandidates());
    if (result.created || result.resolved) {
      console.log(`Alertas: ${result.created} nueva(s), ${result.resolved} resuelta(s), ${result.active} activa(s)`);
    }
    return result;
  } finally {
    running = false;
    if (rerun) { rerun = false; setImmediate(() => evaluateAll().catch((e) => console.error('Error en servicio de alertas:', e.message))); }
  }
};

const requestEvaluation = (delayMs = 1500) => {
  if (process.env.ALERTS_DISABLED === '1') return;
  clearTimeout(timer);
  timer = setTimeout(() => evaluateAll().catch((e) => console.error('Error en servicio de alertas:', e.message)), delayMs);
  if (timer.unref) timer.unref();
};

const startAlertService = () => {
  console.log('Servicio de alertas iniciado (tras cada cambio y cada 5 minutos)');
  evaluateAll().catch((e) => console.error('Error en servicio de alertas:', e.message));
  setInterval(() => evaluateAll().catch((e) => console.error('Error en servicio de alertas:', e.message)), 5 * 60 * 1000);
};

module.exports = { startAlertService, requestEvaluation, evaluateAll };
