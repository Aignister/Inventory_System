const pool = require('../config/db');
const { OPEN_STATUSES } = require('../constants/sales');

const getAllCustomers = async ({ search, includeInactive = false } = {}) => {
  const conditions = [];
  const params = [OPEN_STATUSES];
  if (!includeInactive) conditions.push('c.is_active = true');
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(c.name ILIKE $${params.length} OR c.code ILIKE $${params.length} OR c.email ILIKE $${params.length})`);
  }

  const result = await pool.query(`
    SELECT
      c.*,
      COUNT(so.order_id) FILTER (WHERE so.status <> 'CANCELLED')                      AS orders_count,
      COUNT(so.order_id) FILTER (WHERE so.status = ANY($1::text[]))                   AS open_orders,
      COALESCE(SUM(so.total_amount) FILTER (WHERE so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED')), 0) AS total_sold,
      MAX(so.order_date) FILTER (WHERE so.status <> 'CANCELLED')                      AS last_order_date
    FROM customers c
    LEFT JOIN sales_orders so ON so.customer_id = c.customer_id
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    GROUP BY c.customer_id
    ORDER BY c.is_active DESC, c.name
  `, params);
  return result.rows;
};

const ORDER_FROM = `
  FROM sales_orders so
  JOIN customers c ON c.customer_id = so.customer_id
  LEFT JOIN warehouses w ON w.warehouse_id = so.warehouse_id
`;

const buildWhere = (f) => {
  const conditions = [];
  const params = [];
  const add = (sql, value) => { params.push(value); conditions.push(sql.replace('?', `$${params.length}`)); };

  if (f.status)      add('so.status = ?', f.status);
  if (f.customer_id) add('so.customer_id = ?::uuid', f.customer_id);
  if (f.date_from)   add('so.order_date >= ?::date', f.date_from);
  if (f.date_to)     add('so.order_date <= ?::date', f.date_to);
  if (f.search) {
    params.push(`%${f.search}%`);
    const n = params.length;
    conditions.push(`(so.order_number ILIKE $${n} OR c.name ILIKE $${n} OR c.code ILIKE $${n})`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
};

const getOrders = async (filters = {}, { limit = 25, offset = 0 } = {}) => {
  const { where, params } = buildWhere(filters);

  const [rows, summary] = await Promise.all([
    pool.query(`
      SELECT
        so.order_id, so.order_number, so.status, so.channel, so.order_date, so.promised_date,
        so.total_amount, so.created_at,
        c.customer_id, c.name AS customer_name, c.code AS customer_code,
        w.name AS warehouse,
        (SELECT COUNT(*) FROM sales_order_lines l WHERE l.order_id = so.order_id) AS lines_count,
        (SELECT COALESCE(SUM(l.quantity_ordered), 0)   FROM sales_order_lines l WHERE l.order_id = so.order_id) AS units_ordered,
        (SELECT COALESCE(SUM(l.quantity_delivered), 0) FROM sales_order_lines l WHERE l.order_id = so.order_id) AS units_shipped,
        (so.promised_date IS NOT NULL AND so.promised_date < CURRENT_DATE AND so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED')) AS is_late
      ${ORDER_FROM}
      ${where}
      ORDER BY so.order_date DESC, so.order_number DESC
      LIMIT ${Number(limit)} OFFSET ${Number(offset)}
    `, params),
    pool.query(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(so.total_amount) FILTER (WHERE so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED')), 0) AS sales_total,
        COUNT(*) FILTER (WHERE so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED')) AS to_fulfill,
        COUNT(*) FILTER (WHERE so.status = 'DRAFT') AS drafts,
        COUNT(*) FILTER (WHERE so.promised_date IS NOT NULL AND so.promised_date < CURRENT_DATE AND so.status IN ('CONFIRMED', 'PARTIALLY_SHIPPED')) AS late
      ${ORDER_FROM}
      ${where}
    `, params),
  ]);

  const s = summary.rows[0];
  return {
    orders: rows.rows,
    total: Number(s.total),
    summary: {
      sales_total: Number(s.sales_total),
      to_fulfill: Number(s.to_fulfill),
      drafts: Number(s.drafts),
      late: Number(s.late),
    },
  };
};

const getOrderById = async (order_id) => {
  const orderResult = await pool.query(`
    SELECT
      so.*,
      c.name  AS customer_name,
      c.code  AS customer_code,
      c.email AS customer_email,
      c.phone AS customer_phone,
      w.name  AS warehouse,
      w.is_active AS warehouse_active,
      u.first_name || ' ' || u.last_name AS created_by_name
    FROM sales_orders so
    JOIN customers c ON c.customer_id = so.customer_id
    LEFT JOIN warehouses w ON w.warehouse_id = so.warehouse_id
    LEFT JOIN users u ON u.user_id = so.created_by
    WHERE so.order_id = $1
  `, [order_id]);
  const order = orderResult.rows[0];
  if (!order) return null;

  const [lines, shipments, returns] = await Promise.all([
    pool.query(`
      SELECT
        l.line_id, l.product_id, l.quantity_ordered, l.quantity_delivered, l.quantity_returned,
        l.quantity_ordered - l.quantity_delivered AS quantity_pending,
        l.unit_price, l.discount_pct, l.line_total, l.benefit_per_unit,
        p.sku, p.name AS product_name, p.unit_of_measure, p.is_active AS product_active,
        pc.name AS category_at_sale,
        COALESCE(s.quantity_available, 0) AS available_now
      FROM sales_order_lines l
      JOIN products p ON p.product_id = l.product_id
      LEFT JOIN product_categories pc ON pc.category_id = l.category_id
      LEFT JOIN inventory_stock s ON s.product_id = l.product_id AND s.warehouse_id = $2
      WHERE l.order_id = $1
      ORDER BY p.name
    `, [order_id, order.warehouse_id]),
    pool.query(`
      SELECT sh.shipment_id, sh.shipment_number, sh.shipped_at, sh.notes,
             u.first_name || ' ' || u.last_name AS shipped_by_name,
             sl.quantity, p.sku, p.name AS product_name, p.unit_of_measure
      FROM sales_shipments sh
      JOIN sales_shipment_lines sl ON sl.shipment_id = sh.shipment_id
      JOIN sales_order_lines l ON l.line_id = sl.line_id
      JOIN products p ON p.product_id = l.product_id
      LEFT JOIN users u ON u.user_id = sh.shipped_by
      WHERE sh.order_id = $1
      ORDER BY sh.shipped_at, p.name
    `, [order_id]),
    pool.query(`
      SELECT r.return_id, r.return_number, r.returned_at, r.reason_code, r.notes,
             u.first_name || ' ' || u.last_name AS returned_by_name,
             rl.quantity, p.sku, p.name AS product_name, p.unit_of_measure
      FROM sales_returns r
      JOIN sales_return_lines rl ON rl.return_id = r.return_id
      JOIN sales_order_lines l ON l.line_id = rl.line_id
      JOIN products p ON p.product_id = l.product_id
      LEFT JOIN users u ON u.user_id = r.returned_by
      WHERE r.order_id = $1
      ORDER BY r.returned_at, p.name
    `, [order_id]),
  ]);

  const group = (rows, idKey, numberKey, extra) => {
    const map = new Map();
    for (const row of rows) {
      if (!map.has(row[idKey])) map.set(row[idKey], { id: row[idKey], number: row[numberKey], ...extra(row), items: [] });
      map.get(row[idKey]).items.push({ sku: row.sku, name: row.product_name, unit: row.unit_of_measure, quantity: row.quantity });
    }
    return [...map.values()];
  };

  return {
    ...order,
    lines: lines.rows,
    shipments: group(shipments.rows, 'shipment_id', 'shipment_number', (r) => ({ at: r.shipped_at, by: r.shipped_by_name, notes: r.notes })),
    returns: group(returns.rows, 'return_id', 'return_number', (r) => ({ at: r.returned_at, by: r.returned_by_name, notes: r.notes, reason_code: r.reason_code })),
  };
};

module.exports = { getAllCustomers, getOrders, getOrderById };
