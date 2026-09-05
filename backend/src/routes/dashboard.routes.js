const router = require('express').Router();
const pool   = require('../config/db');
const { verifyToken } = require('../middleware/auth.middleware');

router.use(verifyToken);

router.get('/warehouse-occupancy', async (req, res) => {
  try {
    const result = await pool.query(`SELECT * FROM v_warehouse_occupancy ORDER BY occupancy_pct DESC`);
    res.json({ warehouses: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener ocupacion de almacenes' });
  }
});

router.get('/product-summary', async (req, res) => {
  try {
    const result = await pool.query(`SELECT * FROM v_product_stock_summary ORDER BY stock_status, name`);
    res.json({ products: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener resumen de productos' });
  }
});

router.get('/monthly-sales', async (req, res) => {
  try {
    const { product_id, months = 12 } = req.query;
    const where  = product_id ? `WHERE product_id = $1` : '';
    const params = product_id ? [product_id] : [];

    const result = await pool.query(`
      SELECT * FROM v_monthly_sales
      ${where}
      ORDER BY month DESC
      LIMIT ${parseInt(months) * (product_id ? 1 : 100)}
    `, params);
    res.json({ sales: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener ventas mensuales' });
  }
});

router.get('/kpis', async (req, res) => {
  try {
    const [products, stock, alerts, orders] = await Promise.all([
      pool.query(`SELECT COUNT(*) FROM products WHERE is_active = true`),
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE stock_status = 'LOW_STOCK')  AS low_stock,
          COUNT(*) FILTER (WHERE stock_status = 'OUT_OF_STOCK') AS out_of_stock
        FROM v_product_stock_summary
      `),
      pool.query(`SELECT COUNT(*) FROM system_alerts WHERE status = 'PENDING'`),
      pool.query(`
        SELECT COUNT(*) FROM sales_orders
        WHERE DATE_TRUNC('month', order_date) = DATE_TRUNC('month', NOW())
          AND status != 'CANCELLED'
      `),
    ]);

    res.json({
      kpis: {
        total_products:     parseInt(products.rows[0].count),
        low_stock_products: parseInt(stock.rows[0].low_stock),
        out_of_stock:       parseInt(stock.rows[0].out_of_stock),
        pending_alerts:     parseInt(alerts.rows[0].count),
        orders_this_month:  parseInt(orders.rows[0].count),
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Error al obtener KPIs' });
  }
});

module.exports = router;