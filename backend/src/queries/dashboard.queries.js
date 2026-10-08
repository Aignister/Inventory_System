const pool = require('../config/db');
const { getAlertSummary } = require('./alerts.queries');
const { getAllMovements } = require('./movements.queries');
const { OPEN_ALERT_STATUSES, IDLE_DAYS } = require('../constants/alerts');

const SOLD = `('CONFIRMED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED')`;
const NET = `(so.subtotal - so.discount_amount)`;
const num = (v) => Number(v ?? 0);

const getInventoryValue = async () => {
  const r = await pool.query(`
    SELECT
      (SELECT COALESCE(SUM(s.quantity_on_hand * p.standard_cost), 0) FROM inventory_stock s JOIN products p ON p.product_id = s.product_id) AS products_value,
      (SELECT COALESCE(SUM(s.quantity_on_hand * r.unit_cost), 0)     FROM material_stock  s JOIN raw_materials r ON r.material_id = s.material_id) AS materials_value
  `);
  return { products: num(r.rows[0].products_value), materials: num(r.rows[0].materials_value) };
};

const getSalesKpi = async (days) => {
  const r = await pool.query(`
    SELECT
      COALESCE(SUM(${NET}) FILTER (WHERE so.order_date >= CURRENT_DATE - ($1::int - 1)), 0) AS current_net,
      COUNT(*)            FILTER (WHERE so.order_date >= CURRENT_DATE - ($1::int - 1))     AS current_orders,
      COALESCE(SUM(${NET}) FILTER (WHERE so.order_date <  CURRENT_DATE - ($1::int - 1)), 0) AS previous_net
    FROM sales_orders so
    WHERE so.status IN ${SOLD} AND so.order_date >= CURRENT_DATE - (2 * $1::int - 1) AND so.order_date <= CURRENT_DATE
  `, [days]);
  const s = r.rows[0];
  const current = num(s.current_net);
  const previous = num(s.previous_net);
  return {
    net: current, orders: Number(s.current_orders), previous_net: previous,
    change_pct: previous > 0 ? ((current - previous) / previous) * 100 : null,
  };
};

const getMonthlySales = async () => {
  const r = await pool.query(`
    SELECT to_char(m, 'YYYY-MM') AS month, COALESCE(SUM(${NET}), 0) AS net, COUNT(so.order_id) AS orders
    FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '5 months', date_trunc('month', CURRENT_DATE), INTERVAL '1 month') m
    LEFT JOIN sales_orders so ON date_trunc('month', so.order_date) = m AND so.status IN ${SOLD}
    GROUP BY m ORDER BY m
  `);
  return r.rows.map((x) => ({ month: x.month, net: num(x.net), orders: Number(x.orders) }));
};

const getOrdersToFulfill = async () => {
  const [counts, list] = await Promise.all([
    pool.query(`
      SELECT COUNT(*) AS to_fulfill,
             COUNT(*) FILTER (WHERE promised_date IS NOT NULL AND promised_date < CURRENT_DATE) AS late
      FROM sales_orders WHERE status IN ('CONFIRMED', 'PARTIALLY_SHIPPED')
    `),
    pool.query(`
      SELECT so.order_id, so.order_number, so.status, so.promised_date, so.total_amount, c.name AS customer_name,
             (so.promised_date IS NOT NULL AND so.promised_date < CURRENT_DATE) AS is_late
      FROM sales_orders so JOIN customers c ON c.customer_id = so.customer_id
      WHERE so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED')
      ORDER BY so.promised_date NULLS LAST, so.order_number
      LIMIT 6
    `),
  ]);
  return { to_fulfill: Number(counts.rows[0].to_fulfill), late: Number(counts.rows[0].late), list: list.rows };
};

const getTopProducts = async (days) => {
  const r = await pool.query(`
    SELECT p.product_id, p.sku, p.name, SUM(l.quantity_ordered) AS units, SUM(l.line_total) AS revenue
    FROM sales_order_lines l
    JOIN sales_orders so ON so.order_id = l.order_id
    JOIN products p ON p.product_id = l.product_id
    WHERE so.status IN ${SOLD} AND so.order_date >= CURRENT_DATE - ($1::int - 1) AND so.order_date <= CURRENT_DATE
    GROUP BY p.product_id, p.sku, p.name
    ORDER BY revenue DESC
    LIMIT 5
  `, [days]);
  return r.rows.map((x) => ({ ...x, units: num(x.units), revenue: num(x.revenue) }));
};

const getStockHealth = async () => {
  const [products, materials] = await Promise.all([
    pool.query(`
      SELECT COUNT(*) AS total,
             COUNT(*) FILTER (WHERE total_stock <= 0) AS out,
             COUNT(*) FILTER (WHERE total_stock > 0 AND total_available <= reorder_point) AS low,
             COUNT(*) FILTER (WHERE total_stock > 0 AND total_available >  reorder_point) AS ok,
             COUNT(*) FILTER (WHERE is_overstock) AS overstock
      FROM v_product_stock_summary
    `),
    pool.query(`
      SELECT COUNT(*) AS total,
             COUNT(*) FILTER (WHERE COALESCE(s.stock, 0) <= 0) AS out,
             COUNT(*) FILTER (WHERE COALESCE(s.stock, 0) > 0 AND COALESCE(s.available, 0) <= r.reorder_point) AS low,
             COUNT(*) FILTER (WHERE COALESCE(s.stock, 0) > 0 AND COALESCE(s.available, 0) >  r.reorder_point) AS ok,
             COUNT(*) FILTER (WHERE r.reorder_quantity > 0 AND COALESCE(s.stock, 0) > r.reorder_point + 2 * r.reorder_quantity) AS overstock
      FROM raw_materials r
      LEFT JOIN LATERAL (SELECT SUM(quantity_on_hand) AS stock, SUM(quantity_available) AS available FROM material_stock WHERE material_id = r.material_id) s ON true
      WHERE r.is_active = true
    `),
  ]);
  const shape = (x) => ({ total: Number(x.total), out: Number(x.out), low: Number(x.low), ok: Number(x.ok), overstock: Number(x.overstock) });
  return { products: shape(products.rows[0]), materials: shape(materials.rows[0]) };
};

const getIdleCapital = async () => {
  const r = await pool.query(`
    SELECT * FROM (
      SELECT 'PRODUCT' AS kind, p.product_id AS id, p.sku, p.name, p.unit_of_measure,
             s.stock, s.stock * p.standard_cost AS value, s.days
      FROM products p
      JOIN LATERAL (
        SELECT SUM(quantity_on_hand) AS stock,
               EXTRACT(DAY FROM NOW() - COALESCE(MAX(last_exit_at), MAX(last_entry_at))) AS days
        FROM inventory_stock WHERE product_id = p.product_id
      ) s ON true
      WHERE p.is_active AND s.stock > 0 AND s.days > $1
      UNION ALL
      SELECT 'MATERIAL', r.material_id, r.sku, r.name, r.unit_of_measure,
             s.stock, s.stock * r.unit_cost, m.days
      FROM raw_materials r
      JOIN LATERAL (SELECT SUM(quantity_on_hand) AS stock FROM material_stock WHERE material_id = r.material_id) s ON true
      JOIN LATERAL (
        SELECT EXTRACT(DAY FROM NOW() - COALESCE(MAX(moved_at) FILTER (WHERE movement_type = 'ISSUE'), MAX(moved_at) FILTER (WHERE movement_type = 'RECEIPT'))) AS days
        FROM inventory_movements WHERE material_id = r.material_id
      ) m ON true
      WHERE r.is_active AND s.stock > 0 AND m.days > $1
    ) x
    ORDER BY value DESC
  `, [IDLE_DAYS]);
  const rows = r.rows.map((x) => ({ ...x, stock: num(x.stock), value: num(x.value), days: num(x.days) }));
  return { days: IDLE_DAYS, count: rows.length, value: rows.reduce((s, x) => s + x.value, 0), top: rows.slice(0, 5) };
};

const getOpenAlerts = async () => {
  const [summary, list] = await Promise.all([
    getAlertSummary(),
    pool.query(`
      SELECT alert_id, alert_type, severity, status, title, entity_type, entity_id, triggered_at
      FROM system_alerts WHERE status = ANY($1::text[])
      ORDER BY (status = 'PENDING') DESC, CASE severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END, triggered_at DESC
      LIMIT 6
    `, [OPEN_ALERT_STATUSES]),
  ]);
  return { summary, list: list.rows };
};

const getWarehouses = async () => {
  const r = await pool.query(`
    SELECT warehouse_id, code, name, occupancy_pct, occupied_volume_m3, capacity_m3, status
    FROM v_warehouse_occupancy ORDER BY occupancy_pct DESC
  `);
  return r.rows;
};

const isoDaysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };

const getOverview = async ({ days = 30 } = {}) => {
  const [inventoryValue, sales, monthly, fulfill, topProducts, health, idle, alerts, warehouses, recent, period] = await Promise.all([
    getInventoryValue(), getSalesKpi(days), getMonthlySales(), getOrdersToFulfill(), getTopProducts(days),
    getStockHealth(), getIdleCapital(), getOpenAlerts(), getWarehouses(),
    getAllMovements({}, { limit: 8 }),
    getAllMovements({ date_from: isoDaysAgo(days - 1) }, { limit: 1 }),
  ]);

  return {
    generated_at: new Date().toISOString(),
    period_days: days,
    inventory_value: { ...inventoryValue, total: inventoryValue.products + inventoryValue.materials },
    sales: { ...sales, monthly, top_products: topProducts },
    fulfillment: fulfill,
    stock_health: health,
    idle_capital: idle,
    alerts,
    warehouses,
    movements: {
      recent: recent.movements,
      period: { count: period.total, inbound_value: period.summary.inbound_value, outbound_value: period.summary.outbound_value },
    },
  };
};

module.exports = { getOverview };
