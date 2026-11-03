const pool = require('../config/db');
const { FRESH_INSIGHTS_RUN, LATEST_RUNS } = require('./ml.queries');

const getItemsWithForecast = async (itemType) => {
  const isProduct = itemType === 'product';
  const col = isProduct ? 'product_id' : 'material_id';
  const { rows } = await pool.query(`
    WITH r AS (${FRESH_INSIGHTS_RUN}), lr AS (${LATEST_RUNS})
    SELECT
      i.run_id, i.${col} AS id, it.sku, it.name, it.unit_of_measure AS unit,
      it.reorder_point, it.reorder_quantity, it.lead_time_days AS item_lead_time,
      ${isProduct ? 'it.standard_cost' : 'it.unit_cost'} AS unit_cost,
      COALESCE(s.on_hand, 0) AS on_hand, COALESCE(s.available, 0) AS available,
      i.as_of_date, i.avg_daily_demand, i.demand_cv, i.lead_time_days, i.abc_class, i.xyz_class, i.days_idle,
      i.overstock_risk, i.suggested_safety_stock, i.suggested_reorder_point,
      p7.predicted_demand AS forecast_7d,
      p30.predicted_demand AS forecast_30d, p30.confidence_lower AS forecast_30d_low, p30.confidence_upper AS forecast_30d_high,
      p30.confidence_score
    FROM ml_insights i
    JOIN ${isProduct ? 'products' : 'raw_materials'} it ON it.${col} = i.${col} AND it.is_active
    LEFT JOIN LATERAL (
      SELECT SUM(quantity_on_hand) AS on_hand, SUM(quantity_available) AS available
      FROM ${isProduct ? 'inventory_stock' : 'material_stock'} WHERE ${col} = it.${col}
    ) s ON true
    LEFT JOIN ml_predictions p7  ON p7.run_id  = (SELECT run_id FROM lr WHERE horizon_days = 7)  AND p7.${col}  = i.${col}
    LEFT JOIN ml_predictions p30 ON p30.run_id = (SELECT run_id FROM lr WHERE horizon_days = 30) AND p30.${col} = i.${col}
    WHERE i.run_id = (SELECT run_id FROM r)
    ORDER BY it.sku
  `);
  return rows;
};

const getBomAvailability = async () => (await pool.query(`
  SELECT b.product_id, b.material_id, r.sku, r.name, r.unit_of_measure AS unit, b.quantity_required,
         COALESCE((SELECT SUM(quantity_available) FROM material_stock ms WHERE ms.material_id = b.material_id), 0) AS available
  FROM bill_of_materials b JOIN raw_materials r ON r.material_id = b.material_id
`)).rows;

const createGeneration = async ({ mode, trigger, userId, mlRunId, model }) => (await pool.query(`
  INSERT INTO ai_generation_runs (mode, trigger, requested_by, ml_run_id, model)
  VALUES ($1, $2, $3, $4, $5) RETURNING *
`, [mode, trigger, userId, mlRunId, model])).rows[0];

const failGeneration = async (generationId, error) => pool.query(`
  UPDATE ai_generation_runs SET status = 'FAILED', finished_at = NOW(), error = $2 WHERE generation_id = $1
`, [generationId, error]);

const saveGeneration = async (client, generation, recs) => {
  await client.query(`
    UPDATE ai_recommendations
    SET status = 'EXPIRED', resolved_at = NOW(), resolution_notes = 'Reemplazada por una generación más reciente'
    WHERE status = 'PENDING'
  `);
  for (const r of recs) {
    await client.query(`
      INSERT INTO ai_recommendations (
        generation_id, run_id, rec_type, product_id, material_id, ml_data_snapshot, ml_confidence,
        report_text, report_generated_at, title, priority, action, dedupe_key, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, $10, $11, $12, NOW() + make_interval(days => $13))
    `, [
      generation.generation_id, r.run_id, r.rec_type, r.product_id, r.material_id, JSON.stringify(r.snapshot), r.confidence,
      r.text, r.title, r.priority, JSON.stringify(r.action), r.key, r.ttl_days,
    ]);
  }
  await client.query(`
    UPDATE ai_generation_runs SET
      status = 'COMPLETED', finished_at = NOW(), mode = $2, model = $3, n_candidates = $4, n_recommendations = $5,
      input_tokens = $6, output_tokens = $7, cost_usd = $8, summary_text = $9, error = $10
    WHERE generation_id = $1
  `, [
    generation.generation_id, generation.mode, generation.model, generation.n_candidates, recs.length,
    generation.input_tokens, generation.output_tokens, generation.cost_usd, generation.summary_text, generation.error,
  ]);
};

const expireStale = async () => pool.query(`
  UPDATE ai_recommendations
  SET status = 'EXPIRED', resolved_at = NOW(), resolution_notes = 'Caducó sin ser atendida'
  WHERE status = 'PENDING' AND expires_at < NOW()
`);

const getGenerations = async (limit = 10) => (await pool.query(`
  SELECT g.*, u.first_name || ' ' || u.last_name AS requested_by_name
  FROM ai_generation_runs g LEFT JOIN users u ON u.user_id = g.requested_by
  ORDER BY g.started_at DESC LIMIT $1
`, [limit])).rows;

const getUsageTotals = async () => (await pool.query(`
  SELECT COUNT(*) FILTER (WHERE mode = 'AI' AND status = 'COMPLETED') AS ai_generations,
         COALESCE(SUM(input_tokens), 0) AS input_tokens, COALESCE(SUM(output_tokens), 0) AS output_tokens,
         COALESCE(SUM(cost_usd), 0) AS cost_usd,
         COALESCE(SUM(cost_usd) FILTER (WHERE started_at >= date_trunc('month', NOW())), 0) AS month_cost_usd
  FROM ai_generation_runs
`)).rows[0];

module.exports = {
  getItemsWithForecast, getBomAvailability, createGeneration, failGeneration, saveGeneration, expireStale,
  getGenerations, getUsageTotals,
};
