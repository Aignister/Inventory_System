const pool = require('../config/db');
const { STOCKOUT_ALERT, OVERSTOCK_ALERT, ROP_LOW, ROP_HIGH, INSIGHT_MAX_AGE_DAYS } = require('../constants/ml');

const LATEST_RUNS = `
  SELECT DISTINCT ON (horizon_days)
    run_id, model_version, model_type, horizon_days, training_data_from, training_data_to, completed_at,
    mae, baseline_mae, wape, r_squared, n_samples,
    params->>'baseline' AS baseline,
    (params->>'interval_coverage_holdout')::float8 AS coverage_holdout,
    feature_importance
  FROM ml_model_runs
  WHERE status = 'COMPLETED' AND scope = 'DEMAND' AND horizon_days IS NOT NULL
  ORDER BY horizon_days, completed_at DESC
`;

const INSIGHTS_RUN = `
  SELECT mr.run_id FROM ml_model_runs mr
  WHERE mr.status = 'COMPLETED' AND EXISTS (SELECT 1 FROM ml_insights i WHERE i.run_id = mr.run_id)
  ORDER BY mr.completed_at DESC LIMIT 1
`;

const FRESH_INSIGHTS_RUN = `
  SELECT mr.run_id FROM ml_model_runs mr
  WHERE mr.run_id = (${INSIGHTS_RUN}) AND mr.completed_at >= NOW() - make_interval(days => ${INSIGHT_MAX_AGE_DAYS})
`;

const getLatestRuns = async () => (await pool.query(LATEST_RUNS)).rows;

const getLiveAccuracy = async () => (await pool.query(`
  SELECT horizon_days,
         COUNT(*) AS n,
         SUM(ABS(actual_demand - predicted_demand)) / NULLIF(SUM(actual_demand), 0) AS wape,
         AVG(CASE WHEN actual_demand BETWEEN confidence_lower AND confidence_upper THEN 1 ELSE 0 END) AS coverage,
         MAX(period_end) AS last_period_end
  FROM ml_predictions
  WHERE actual_demand IS NOT NULL AND product_id IS NOT NULL
  GROUP BY horizon_days ORDER BY horizon_days
`)).rows;

const getRunHistory = async (limit = 20) => (await pool.query(`
  SELECT run_id, model_version, horizon_days, training_data_to, completed_at, mae, baseline_mae, wape,
         (params->>'interval_coverage_holdout')::float8 AS coverage_holdout, n_samples
  FROM ml_model_runs WHERE status = 'COMPLETED' AND scope = 'DEMAND'
  ORDER BY completed_at DESC LIMIT $1
`, [limit])).rows;

const ROP_STATUS_SQL = `CASE
  WHEN i.current_reorder_point < ${ROP_LOW.factor} * i.suggested_reorder_point - ${ROP_LOW.slack} THEN 'LOW'
  WHEN i.current_reorder_point > ${ROP_HIGH.factor} * i.suggested_reorder_point + ${ROP_HIGH.slack} THEN 'HIGH'
  ELSE 'OK' END`;

const RISK_FILTERS = {
  stockout: `i.stockout_risk >= ${STOCKOUT_ALERT}`,
  overstock: `i.overstock_risk >= ${OVERSTOCK_ALERT}`,
  reorder: `(${ROP_STATUS_SQL}) <> 'OK'`,
};

const getInsights = async ({ itemType = 'product', abc, xyz, risk } = {}) => {
  const isProduct = itemType === 'product';
  const col = isProduct ? 'product_id' : 'material_id';
  const conditions = [`i.${col} IS NOT NULL`];
  const params = [];
  if (abc) { params.push(abc); conditions.push(`i.abc_class = $${params.length}`); }
  if (xyz) { params.push(xyz); conditions.push(`i.xyz_class = $${params.length}`); }
  if (risk) conditions.push(RISK_FILTERS[risk]);

  const item = isProduct
    ? `JOIN products it ON it.product_id = i.product_id
       JOIN product_categories pc ON pc.category_id = it.category_id`
    : `JOIN raw_materials it ON it.material_id = i.material_id`;

  const { rows } = await pool.query(`
    WITH r AS (${INSIGHTS_RUN}),
    latest AS (${LATEST_RUNS})
    SELECT
      i.${col} AS item_id, it.sku, it.name, it.unit_of_measure, ${isProduct ? 'pc.name' : 'NULL'} AS category,
      i.as_of_date, i.avg_daily_demand, i.demand_cv, i.stock_available, i.days_of_cover, i.lead_time_days,
      i.stockout_risk, i.overstock_risk, i.abc_class, i.xyz_class, i.days_idle,
      i.suggested_safety_stock, i.suggested_reorder_point, i.current_reorder_point, ${ROP_STATUS_SQL} AS rop_status,
      p7.predicted_demand AS forecast_7d, p7.confidence_lower AS forecast_7d_low, p7.confidence_upper AS forecast_7d_high,
      p30.predicted_demand AS forecast_30d, p30.confidence_lower AS forecast_30d_low, p30.confidence_upper AS forecast_30d_high,
      p30.confidence_score
    FROM ml_insights i
    ${item}
    LEFT JOIN ml_predictions p30 ON p30.run_id = (SELECT run_id FROM latest WHERE horizon_days = 30) AND p30.${col} = i.${col}
    LEFT JOIN ml_predictions p7  ON p7.run_id  = (SELECT run_id FROM latest WHERE horizon_days = 7)  AND p7.${col}  = i.${col}
    WHERE i.run_id = (SELECT run_id FROM r) AND ${conditions.join(' AND ')}
    ORDER BY i.stockout_risk DESC NULLS LAST, i.abc_class, it.sku
  `, params);
  return rows;
};

const getInsightsSummary = async () => (await pool.query(`
  WITH r AS (${INSIGHTS_RUN})
  SELECT
    CASE WHEN product_id IS NOT NULL THEN 'product' ELSE 'material' END AS item_type,
    COUNT(*) AS total,
    COUNT(*) FILTER (WHERE abc_class = 'A') AS class_a,
    COUNT(*) FILTER (WHERE ${RISK_FILTERS.stockout}) AS stockout,
    COUNT(*) FILTER (WHERE ${RISK_FILTERS.overstock}) AS overstock,
    COUNT(*) FILTER (WHERE ${RISK_FILTERS.reorder}) AS reorder,
    MAX(as_of_date) AS as_of_date
  FROM ml_insights i WHERE run_id = (SELECT run_id FROM r)
  GROUP BY 1
`)).rows;

const weeklyDemandSql = (isProduct) => `
  WITH d AS (
    SELECT o.order_date AS day, SUM(l.quantity_ordered ${isProduct ? '' : '* b.quantity_required'}) AS qty
    FROM sales_order_lines l
    JOIN sales_orders o ON o.order_id = l.order_id
    ${isProduct ? 'WHERE l.product_id = $1::uuid' : 'JOIN bill_of_materials b ON b.product_id = l.product_id WHERE b.material_id = $1::uuid'}
      AND o.order_date > $2::date - ($3::int * 7) AND o.order_date <= $2::date
    GROUP BY 1
  )
  SELECT gs.week::date AS week_start, COALESCE(SUM(d.qty), 0)::float8 AS qty
  FROM generate_series(date_trunc('week', $2::date - ($3::int * 7 - 7)), date_trunc('week', $2::date), interval '1 week') gs(week)
  LEFT JOIN d ON date_trunc('week', d.day) = gs.week
  GROUP BY gs.week ORDER BY gs.week
`;

const getItemForecast = async (itemType, id, { weeks = 26 } = {}) => {
  const isProduct = itemType === 'product';
  const col = isProduct ? 'product_id' : 'material_id';
  const runs = await getLatestRuns();
  if (!runs.length) return { runs: [], predictions: [], insight: null, history: [], track_record: [] };
  const asOf = runs.reduce((m, r) => (r.training_data_to > m ? r.training_data_to : m), runs[0].training_data_to);

  const [predictions, insight, history, track] = await Promise.all([
    pool.query(`
      SELECT horizon_days, period_start, period_end, predicted_demand, confidence_lower, confidence_upper, confidence_score, seasonality_index
      FROM ml_predictions WHERE run_id = ANY($1::uuid[]) AND ${col} = $2::uuid ORDER BY horizon_days
    `, [runs.map((r) => r.run_id), id]),
    pool.query(`
      WITH r AS (${INSIGHTS_RUN})
      SELECT i.*, ${ROP_STATUS_SQL} AS rop_status FROM ml_insights i WHERE i.run_id = (SELECT run_id FROM r) AND i.${col} = $1::uuid
    `, [id]),
    pool.query(weeklyDemandSql(isProduct), [id, asOf, weeks]),
    pool.query(`
      SELECT horizon_days, period_start, period_end, predicted_demand, confidence_lower, confidence_upper, actual_demand
      FROM ml_predictions WHERE ${col} = $1::uuid AND actual_demand IS NOT NULL
      ORDER BY period_end DESC LIMIT 12
    `, [id]),
  ]);
  return {
    as_of: asOf,
    runs: runs.map(({ feature_importance, ...r }) => r),
    predictions: predictions.rows,
    insight: insight.rows[0] || null,
    history: history.rows,
    track_record: track.rows,
  };
};

module.exports = {
  getLatestRuns, getLiveAccuracy, getRunHistory, getInsights, getInsightsSummary, getItemForecast, RISK_FILTERS,
  LATEST_RUNS, INSIGHTS_RUN, FRESH_INSIGHTS_RUN,
};
