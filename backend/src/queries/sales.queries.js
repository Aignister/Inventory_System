const pool = require('../config/db');

const getAllCustomers = async ({ search } = {}) => {
  const params = [];
  const where  = search
    ? `WHERE (c.name ILIKE $1 OR c.code ILIKE $1) AND c.is_active = true`
    : `WHERE c.is_active = true`;
  if (search) params.push(`%${search}%`);

  const result = await pool.query(`
    SELECT
      c.*,
      COUNT(so.order_id) AS total_orders
    FROM customers c
    LEFT JOIN sales_orders so ON so.customer_id = c.customer_id
    ${where}
    GROUP BY c.customer_id
    ORDER BY c.name
  `, params);
  return result.rows;
};

const createCustomer = async (data) => {
  const { code, name, email, phone, segment, city, state, country_code } = data;
  const result = await pool.query(`
    INSERT INTO customers (
      customer_id, code, name, email, phone,
      segment, city, state, country_code
    ) VALUES (
      gen_random_uuid(), $1, $2, $3, $4,
      $5, $6, $7, $8
    )
    RETURNING *
  `, [
    code, name, email || null, phone || null,
    segment || 'GENERAL', city || null, state || null, country_code || 'MX',
  ]);
  return result.rows[0];
};

const updateCustomer = async (customer_id, data) => {
  const { name, email, phone, segment, city, state, country_code } = data;
  const result = await pool.query(`
    UPDATE customers SET
      name         = $1,
      email        = $2,
      phone        = $3,
      segment      = COALESCE($4, segment),
      city         = $5,
      state        = $6,
      country_code = COALESCE($7, country_code)
    WHERE customer_id = $8
    RETURNING *
  `, [
    name, email || null, phone || null, segment || null,
    city || null, state || null, country_code || null,
    customer_id,
  ]);
  return result.rows[0];
};

const deleteCustomer = async (customer_id) => {
  const result = await pool.query(`
    UPDATE customers
    SET is_active = false
    WHERE customer_id = $1
    RETURNING customer_id, name
  `, [customer_id]);
  return result.rows[0];
};

const getAllOrders = async ({ status, customer_id, date_from, date_to, limit = 100 } = {}) => {
  const conditions = [];
  const params = [];
  let i = 1;

  if (status)      { conditions.push(`so.status = $${i++}`);      params.push(status); }
  if (customer_id) { conditions.push(`so.customer_id = $${i++}`); params.push(customer_id); }
  if (date_from)   { conditions.push(`so.order_date >= $${i++}`); params.push(date_from); }
  if (date_to)     { conditions.push(`so.order_date <= $${i++}`); params.push(date_to); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit);

  const result = await pool.query(`
    SELECT
      so.order_id,
      so.order_number,
      so.status,
      so.channel,
      so.order_date,
      so.promised_date,
      so.total_amount,
      so.shipping_mode,
      c.name  AS customer_name,
      c.code  AS customer_code,
      w.name  AS warehouse,
      COUNT(sol.line_id) AS lines_count
    FROM sales_orders so
    JOIN customers    c   ON c.customer_id   = so.customer_id
    LEFT JOIN warehouses w ON w.warehouse_id = so.warehouse_id
    LEFT JOIN sales_order_lines sol ON sol.order_id = so.order_id
    ${where}
    GROUP BY so.order_id, c.name, c.code, w.name
    ORDER BY so.order_date DESC
    LIMIT $${i}
  `, params);
  return result.rows;
};

const getOrderById = async (order_id) => {
  const orderResult = await pool.query(`
    SELECT
      so.*,
      c.name  AS customer_name,
      c.email AS customer_email,
      w.name  AS warehouse
    FROM sales_orders so
    JOIN customers    c   ON c.customer_id   = so.customer_id
    LEFT JOIN warehouses w ON w.warehouse_id = so.warehouse_id
    WHERE so.order_id = $1
  `, [order_id]);

  if (!orderResult.rows[0]) return null;

  const linesResult = await pool.query(`
    SELECT
      sol.line_id,
      sol.quantity_ordered,
      sol.quantity_delivered,
      sol.unit_price,
      sol.discount_pct,
      sol.line_total,
      sol.benefit_per_unit,
      p.product_id,
      p.sku,
      p.name AS product_name,
      p.unit_of_measure,
      pc.name AS category_at_sale
    FROM sales_order_lines sol
    JOIN products p ON p.product_id = sol.product_id
    LEFT JOIN product_categories pc ON pc.category_id = sol.category_id
    WHERE sol.order_id = $1
    ORDER BY p.name
  `, [order_id]);

  return { ...orderResult.rows[0], lines: linesResult.rows };
};

const createOrder = async (data, user_id) => {
  const {
    customer_id, channel, order_date, promised_date,
    shipping_mode, warehouse_id, notes, lines,
  } = data;

  const productIds = lines.map((l) => l.product_id);
  const hasDuplicates = new Set(productIds).size !== productIds.length;
  if (hasDuplicates) {
    throw { status: 400, message: 'No se puede repetir el mismo producto en más de una línea de la orden' };
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const year    = new Date().getFullYear();
    const counter = await client.query(
      `SELECT COUNT(*) FROM sales_orders WHERE EXTRACT(YEAR FROM order_date) = $1`,
      [year]
    );
    const orderNumber = `ORD-${year}-${String(parseInt(counter.rows[0].count) + 1).padStart(5, '0')}`;

    const subtotal = lines.reduce((sum, l) =>
      sum + (l.quantity_ordered * l.unit_price * (1 - (l.discount_pct || 0))), 0
    );

    const orderResult = await client.query(`
      INSERT INTO sales_orders (
        order_id, order_number, customer_id, status, channel,
        order_date, promised_date, shipping_mode, warehouse_id,
        subtotal, total_amount, notes, created_by
      ) VALUES (
        gen_random_uuid(), $1, $2, 'DRAFT', $3,
        $4, $5, $6, $7,
        $8, $8, $9, $10
      )
      RETURNING *
    `, [
      orderNumber, customer_id, channel || 'DIRECT',
      order_date || new Date().toISOString().split('T')[0],
      promised_date || null, shipping_mode || null, warehouse_id || null,
      subtotal.toFixed(4), notes || null, user_id,
    ]);

    const order = orderResult.rows[0];

    for (const line of lines) {
      // A5: una sola consulta trae el costo (para benefit_per_unit, ya
      // corregido en un fix anterior) y la categoría actual del producto
      // (snapshot histórico de esta línea de venta).
      const productResult = await client.query(
        `SELECT standard_cost, category_id FROM products WHERE product_id = $1`,
        [line.product_id]
      );
      if (!productResult.rows[0]) {
        await client.query('ROLLBACK');
        throw { status: 400, message: `El producto especificado no existe` };
      }
      const { standard_cost, category_id } = productResult.rows[0];

      await client.query(`
        INSERT INTO sales_order_lines (
          line_id, order_id, product_id,
          quantity_ordered, quantity_delivered,
          unit_price, discount_pct, benefit_per_unit, category_id
        ) VALUES (
          gen_random_uuid(), $1, $2,
          $3, 0, $4, $5, $6, $7
        )
      `, [
        order.order_id, line.product_id,
        line.quantity_ordered, line.unit_price,
        line.discount_pct || 0,
        line.unit_price - parseFloat(standard_cost),
        category_id,
      ]);
    }

    await client.query('COMMIT');
    return order;

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const updateOrderStatus = async (order_id, status) => {
  const VALID_STATUSES = ['DRAFT', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
  if (!VALID_STATUSES.includes(status)) {
    throw { status: 400, message: `Estado inválido. Válidos: ${VALID_STATUSES.join(', ')}` };
  }

  const result = await pool.query(`
    UPDATE sales_orders
    SET
      status     = $1,
      updated_at = NOW(),
      delivered_date = CASE WHEN $1 = 'DELIVERED' THEN CURRENT_DATE ELSE delivered_date END,
      shipped_date   = CASE WHEN $1 = 'SHIPPED'   THEN CURRENT_DATE ELSE shipped_date END
    WHERE order_id = $2
    RETURNING *
  `, [status, order_id]);
  return result.rows[0];
};

module.exports = {
  getAllCustomers, createCustomer, updateCustomer, deleteCustomer,
  getAllOrders, getOrderById, createOrder, updateOrderStatus,
};