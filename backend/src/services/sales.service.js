const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { REASON_CODES } = require('../constants/movements');
const { CHANNELS, DEFAULT_TAX_RATE } = require('../constants/sales');
const {
  toNum, lockWarehouses, lockStock, increaseStock, decreaseStock,
  assertWarehouseCapacity, assertWarehouseAccepts, insertMovement,
} = require('./inventory.service');
const { logChange } = require('./audit.service');

const round4 = (v) => Math.round(v * 1e4) / 1e4;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const dateStr = (v) => {
  if (!v) return null;
  if (v instanceof Date) {
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${v.getFullYear()}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
};

const lockOrder = async (client, id) => {
  const r = await client.query(`SELECT * FROM sales_orders WHERE order_id = $1::uuid FOR UPDATE`, [id]);
  if (!r.rows[0]) throw new AppError(404, 'Orden no encontrada');
  return r.rows[0];
};

const loadLines = async (client, orderId) => {
  const r = await client.query(`
    SELECT l.*, p.sku, p.name AS product_name, p.unit_of_measure, p.standard_cost, p.volume_m3, p.is_active AS product_active
    FROM sales_order_lines l
    JOIN products p ON p.product_id = l.product_id
    WHERE l.order_id = $1::uuid
    ORDER BY p.name
    FOR UPDATE OF l
  `, [orderId]);
  return r.rows;
};

const label = (o) => o.order_number;

const audit = (client, order, userId, changes, action = 'UPDATE') =>
  logChange(client, { entityType: 'SALES_ORDER', entityId: order.order_id, entityLabel: label(order), action, changes, userId });

const recalcTotals = async (client, orderId) => {
  const r = await client.query(`
    UPDATE sales_orders so SET
      subtotal        = ROUND(t.gross, 2),
      discount_amount = ROUND(t.disc, 2),
      tax_amount      = ROUND(ROUND(t.gross - t.disc, 2) * so.tax_rate, 2),
      total_amount    = ROUND(t.gross - t.disc, 2) + ROUND(ROUND(t.gross - t.disc, 2) * so.tax_rate, 2),
      updated_at      = NOW()
    FROM (
      SELECT COALESCE(SUM(quantity_ordered * unit_price), 0) AS gross,
             COALESCE(SUM(quantity_ordered * unit_price * discount_pct), 0) AS disc
      FROM sales_order_lines WHERE order_id = $1::uuid
    ) t
    WHERE so.order_id = $1::uuid
    RETURNING so.*
  `, [orderId]);
  return r.rows[0];
};

const normalizeLines = (lines) => {
  if (!Array.isArray(lines) || lines.length === 0) throw new AppError(400, 'La orden debe tener al menos una línea de producto');
  const seen = new Set();
  return lines.map((l) => {
    if (!l.product_id) throw new AppError(400, 'Cada línea requiere un producto');
    if (seen.has(l.product_id)) throw new AppError(400, 'No se puede repetir el mismo producto en más de una línea de la orden');
    seen.add(l.product_id);
    const quantity = round4(toNum(l.quantity_ordered));
    const price = toNum(l.unit_price);
    const discount = toNum(l.discount_pct);
    if (!(quantity > 0)) throw new AppError(400, 'La cantidad de cada línea debe ser mayor a 0');
    if (!(price >= 0) || l.unit_price === '' || l.unit_price == null) throw new AppError(400, 'El precio unitario es requerido y no puede ser negativo');
    if (!(discount >= 0 && discount < 1)) throw new AppError(400, 'El descuento debe estar entre 0 y 99.99%');
    return { product_id: l.product_id, quantity, price, discount };
  });
};

const insertLines = async (client, orderId, lines) => {
  const ids = lines.map((l) => l.product_id);
  const products = await client.query(
    `SELECT product_id, standard_cost, category_id, is_active, sku FROM products WHERE product_id = ANY($1::uuid[])`, [ids]);
  const byId = Object.fromEntries(products.rows.map((p) => [p.product_id, p]));

  for (const l of lines) {
    const p = byId[l.product_id];
    if (!p) throw new AppError(400, 'Uno de los productos especificados no existe');
    if (!p.is_active) throw new AppError(400, `El producto ${p.sku} está desactivado`);
    await client.query(`
      INSERT INTO sales_order_lines (
        line_id, order_id, product_id, quantity_ordered, quantity_delivered,
        unit_price, discount_pct, benefit_per_unit, category_id
      ) VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3, 0, $4, $5, $6, $7)
    `, [orderId, l.product_id, l.quantity, l.price, l.discount, l.price - toNum(p.standard_cost), p.category_id]);
  }
};

const validateHeader = async (client, h) => {
  const customer = await client.query(`SELECT name, is_active FROM customers WHERE customer_id = $1::uuid`, [h.customer_id]);
  if (!customer.rows[0]) throw new AppError(400, 'El cliente especificado no existe');
  if (!customer.rows[0].is_active) throw new AppError(400, 'El cliente está desactivado');

  const wh = await client.query(`SELECT name, is_active FROM warehouses WHERE warehouse_id = $1::uuid`, [h.warehouse_id]);
  if (!wh.rows[0]) throw new AppError(400, 'El almacén especificado no existe');
  if (!wh.rows[0].is_active) throw new AppError(400, 'El almacén está desactivado');

  if (h.channel && !CHANNELS.includes(h.channel)) throw new AppError(400, `Canal inválido. Válidos: ${CHANNELS.join(', ')}`);
  if (!(h.tax_rate >= 0 && h.tax_rate < 1)) throw new AppError(400, 'El IVA debe estar entre 0 y 99.99%');
  if (h.promised_date && h.order_date && h.promised_date < h.order_date) {
    throw new AppError(400, 'La fecha prometida no puede ser anterior a la fecha de la orden');
  }
  return { customerName: customer.rows[0].name, warehouseName: wh.rows[0].name };
};

const createOrder = async (data, userId) => {
  if (!data.customer_id) throw new AppError(400, 'customer_id es requerido');
  if (!data.warehouse_id) throw new AppError(400, 'El almacén desde el que se surtirá la orden es requerido');
  const lines = normalizeLines(data.lines);
  const header = {
    ...data,
    channel: data.channel || 'DIRECT',
    order_date: data.order_date || today(),
    tax_rate: data.tax_rate === undefined || data.tax_rate === '' ? DEFAULT_TAX_RATE : toNum(data.tax_rate),
  };

  return withTransaction(async (client) => {
    const names = await validateHeader(client, header);

    const seq = await client.query(`SELECT nextval('sales_order_seq') AS n`);
    const orderNumber = `ORD-${new Date().getFullYear()}-${String(seq.rows[0].n).padStart(5, '0')}`;

    const r = await client.query(`
      INSERT INTO sales_orders (
        order_id, order_number, customer_id, status, channel, order_date, promised_date,
        shipping_mode, warehouse_id, tax_rate, notes, created_by
      ) VALUES (gen_random_uuid(), $1, $2, 'DRAFT', $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `, [
      orderNumber, header.customer_id, header.channel, header.order_date, header.promised_date || null,
      header.shipping_mode || null, header.warehouse_id, header.tax_rate, header.notes || null, userId,
    ]);
    let order = r.rows[0];
    await insertLines(client, order.order_id, lines);
    order = await recalcTotals(client, order.order_id);

    await audit(client, order, userId, {
      customer: { old: null, new: names.customerName },
      warehouse: { old: null, new: names.warehouseName },
      total: { old: null, new: toNum(order.total_amount) },
      lines_count: { old: null, new: lines.length },
    }, 'CREATE');
    return order;
  });
};

const HEADER_FIELDS = ['customer_id', 'warehouse_id', 'channel', 'order_date', 'promised_date', 'shipping_mode', 'tax_rate', 'notes'];

const updateOrder = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const before = await lockOrder(client, id);
    if (before.status !== 'DRAFT') throw new AppError(409, 'Solo se pueden editar órdenes en borrador');

    const merged = { ...before };
    for (const key of HEADER_FIELDS) if (data[key] !== undefined) merged[key] = data[key] === '' ? null : data[key];
    merged.tax_rate = toNum(merged.tax_rate);
    const orderDate = dateStr(merged.order_date);
    const promised = dateStr(merged.promised_date);
    const names = await validateHeader(client, { ...merged, order_date: orderDate, promised_date: promised });

    const oldTotal = toNum(before.total_amount);
    const changes = {};
    if (merged.customer_id !== before.customer_id) {
      const old = await client.query(`SELECT name FROM customers WHERE customer_id = $1::uuid`, [before.customer_id]);
      changes.customer = { old: old.rows[0]?.name, new: names.customerName };
    }
    if (merged.warehouse_id !== before.warehouse_id) {
      const old = await client.query(`SELECT name FROM warehouses WHERE warehouse_id = $1::uuid`, [before.warehouse_id]);
      changes.warehouse = { old: old.rows[0]?.name, new: names.warehouseName };
    }
    for (const f of ['channel', 'shipping_mode', 'notes']) {
      if ((before[f] || null) !== (merged[f] || null)) changes[f] = { old: before[f] || null, new: merged[f] || null };
    }
    if (toNum(before.tax_rate) !== merged.tax_rate) changes.tax_rate = { old: toNum(before.tax_rate), new: merged.tax_rate };
    if (dateStr(before.order_date) !== orderDate) changes.order_date = { old: dateStr(before.order_date), new: orderDate };
    if (dateStr(before.promised_date) !== promised) changes.promised_date = { old: dateStr(before.promised_date), new: promised };

    await client.query(`
      UPDATE sales_orders SET customer_id = $2, warehouse_id = $3, channel = $4, order_date = $5, promised_date = $6,
        shipping_mode = $7, tax_rate = $8, notes = $9
      WHERE order_id = $1::uuid
    `, [id, merged.customer_id, merged.warehouse_id, merged.channel, orderDate, promised, merged.shipping_mode || null, merged.tax_rate, merged.notes || null]);

    if (data.lines !== undefined) {
      const lines = normalizeLines(data.lines);
      const oldCount = (await client.query(`SELECT COUNT(*) AS n FROM sales_order_lines WHERE order_id = $1::uuid`, [id])).rows[0].n;
      await client.query(`DELETE FROM sales_order_lines WHERE order_id = $1::uuid`, [id]);
      await insertLines(client, id, lines);
      if (Number(oldCount) !== lines.length) changes.lines_count = { old: Number(oldCount), new: lines.length };
      changes.lines_edited = { old: null, new: true };
    }

    const order = await recalcTotals(client, id);
    if (toNum(order.total_amount) !== oldTotal) changes.total = { old: oldTotal, new: toNum(order.total_amount) };
    if (Object.keys(changes).length > 0) await audit(client, order, userId, changes);
    return order;
  });
};

const confirmOrder = async (id, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (order.status !== 'DRAFT') throw new AppError(409, `Solo se puede confirmar una orden en borrador (estado actual: ${order.status})`);
    if (!order.warehouse_id) throw new AppError(400, 'Esta orden no tiene almacén asignado, no se puede reservar stock');
    await lockWarehouses(client, [order.warehouse_id]);

    const lines = await loadLines(client, id);
    if (lines.length === 0) throw new AppError(400, 'La orden no tiene líneas');

    const shortages = [];
    for (const l of lines) {
      if (!l.product_active) shortages.push(`${l.sku}: el producto está desactivado`);
      const stock = await lockStock(client, 'product', l.product_id, order.warehouse_id);
      if (stock.available < toNum(l.quantity_ordered)) {
        shortages.push(`${l.sku} (${l.product_name}): requiere ${toNum(l.quantity_ordered)}, disponible ${stock.available}`);
      }
    }
    if (shortages.length > 0) throw new AppError(409, `No se puede confirmar, stock insuficiente: ${shortages.join('; ')}`);

    for (const l of lines) {
      await client.query(`
        UPDATE inventory_stock SET quantity_reserved = quantity_reserved + $1, last_updated = NOW()
        WHERE product_id = $2::uuid AND warehouse_id = $3::uuid
      `, [l.quantity_ordered, l.product_id, order.warehouse_id]);
    }

    const r = await client.query(`UPDATE sales_orders SET status = 'CONFIRMED', updated_at = NOW() WHERE order_id = $1::uuid RETURNING *`, [id]);
    await audit(client, order, userId, { status: { old: 'DRAFT', new: 'CONFIRMED' } });
    return r.rows[0];
  });
};

const shipOrder = async (id, { lines: requested, notes } = {}, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (!['CONFIRMED', 'PARTIALLY_SHIPPED'].includes(order.status)) {
      throw new AppError(409, `Solo se puede enviar una orden confirmada o con envío parcial (estado actual: ${order.status})`);
    }
    await lockWarehouses(client, [order.warehouse_id]);
    const lines = await loadLines(client, id);

    const toShip = requested === undefined
      ? lines.map((l) => ({ line_id: l.line_id, quantity: round4(toNum(l.quantity_ordered) - toNum(l.quantity_delivered)) }))
      : requested;
    const lineById = Object.fromEntries(lines.map((l) => [l.line_id, l]));
    const items = [];
    const seen = new Set();
    for (const s of toShip) {
      const l = lineById[s.line_id];
      if (!l) throw new AppError(400, 'Una de las líneas no pertenece a esta orden');
      if (seen.has(s.line_id)) throw new AppError(400, 'No se puede repetir una línea en el mismo envío');
      seen.add(s.line_id);
      const quantity = round4(toNum(s.quantity));
      if (quantity === 0) continue;
      const pending = round4(toNum(l.quantity_ordered) - toNum(l.quantity_delivered));
      if (!(quantity > 0)) throw new AppError(400, 'Las cantidades a enviar deben ser mayores a 0');
      if (quantity > pending + 1e-9) throw new AppError(400, `${l.sku}: solo quedan ${pending} por enviar`);
      items.push({ line: l, quantity });
    }
    if (items.length === 0) throw new AppError(400, 'Indica al menos una cantidad a enviar');

    const shortages = [];
    for (const { line, quantity } of items) {
      const stock = await lockStock(client, 'product', line.product_id, order.warehouse_id);
      if (stock.onHand < quantity) shortages.push(`${line.sku}: envío de ${quantity}, existencia ${stock.onHand} (¿hubo un ajuste manual tras la reserva?)`);
    }
    if (shortages.length > 0) throw new AppError(409, `No se puede enviar: existencia insuficiente. ${shortages.join('; ')}`);

    const count = await client.query(`SELECT COUNT(*) AS n FROM sales_shipments WHERE order_id = $1::uuid`, [id]);
    const shipmentNumber = `${order.order_number}-E${Number(count.rows[0].n) + 1}`;
    const shipment = await client.query(`
      INSERT INTO sales_shipments (shipment_id, order_id, shipment_number, shipped_by, notes)
      VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4) RETURNING shipment_id
    `, [id, shipmentNumber, userId, notes || null]);

    for (const { line, quantity } of items) {
      const balance = await decreaseStock(client, 'product', line.product_id, order.warehouse_id, quantity, { touchExit: true, consumeReservation: true });
      await client.query(`UPDATE sales_order_lines SET quantity_delivered = quantity_delivered + $2 WHERE line_id = $1::uuid`, [line.line_id, quantity]);
      await client.query(`INSERT INTO sales_shipment_lines (shipment_id, line_id, quantity) VALUES ($1::uuid, $2::uuid, $3)`, [shipment.rows[0].shipment_id, line.line_id, quantity]);
      await insertMovement(client, {
        product_id: line.product_id, category_id: line.category_id,
        warehouse_id: order.warehouse_id, movement_type: 'ISSUE', quantity, balance_after: balance,
        unit_cost_at_time: line.standard_cost, reference_type: 'SALE', reference_id: id,
        document_number: shipmentNumber, moved_by: userId, notes: `Envío ${shipmentNumber} de la orden ${order.order_number}`,
      });
    }

    const remaining = await client.query(
      `SELECT COALESCE(SUM(quantity_ordered - quantity_delivered), 0) AS n FROM sales_order_lines WHERE order_id = $1::uuid`, [id]);
    const newStatus = Number(remaining.rows[0].n) > 0 ? 'PARTIALLY_SHIPPED' : 'SHIPPED';
    const r = await client.query(`
      UPDATE sales_orders SET status = $2, shipped_date = COALESCE(shipped_date, CURRENT_DATE), updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id, newStatus]);

    await audit(client, order, userId, {
      status: { old: order.status, new: newStatus },
      shipment: { number: shipmentNumber, items: items.map(({ line, quantity }) => ({ sku: line.sku, name: line.product_name, unit: line.unit_of_measure, quantity })) },
    });
    return { order: r.rows[0], shipment_number: shipmentNumber };
  });
};

const closePending = async (id, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (order.status !== 'PARTIALLY_SHIPPED') throw new AppError(409, 'Solo se puede cerrar lo pendiente de una orden con envío parcial');
    const lines = await loadLines(client, id);

    const notShipped = [];
    for (const l of lines) {
      const pending = round4(toNum(l.quantity_ordered) - toNum(l.quantity_delivered));
      if (pending <= 0) continue;
      await client.query(`
        UPDATE inventory_stock SET quantity_reserved = GREATEST(quantity_reserved - $1, 0), last_updated = NOW()
        WHERE product_id = $2::uuid AND warehouse_id = $3::uuid
      `, [pending, l.product_id, order.warehouse_id]);
      notShipped.push({ sku: l.sku, name: l.product_name, unit: l.unit_of_measure, quantity: pending });
      if (toNum(l.quantity_delivered) > 0) {
        await client.query(`UPDATE sales_order_lines SET quantity_ordered = quantity_delivered WHERE line_id = $1::uuid`, [l.line_id]);
      } else {
        await client.query(`DELETE FROM sales_order_lines WHERE line_id = $1::uuid`, [l.line_id]);
      }
    }

    await recalcTotals(client, id);
    const r = await client.query(`UPDATE sales_orders SET status = 'SHIPPED', updated_at = NOW() WHERE order_id = $1::uuid RETURNING *`, [id]);
    await audit(client, order, userId, {
      status: { old: 'PARTIALLY_SHIPPED', new: 'SHIPPED' },
      closed_short: { items: notShipped, total: { old: toNum(order.total_amount), new: toNum(r.rows[0].total_amount) } },
    });
    return r.rows[0];
  });
};

const deliverOrder = async (id, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (order.status !== 'SHIPPED') throw new AppError(409, `Solo se puede marcar como entregada una orden enviada completa (estado actual: ${order.status})`);
    const r = await client.query(`UPDATE sales_orders SET status = 'DELIVERED', delivered_date = CURRENT_DATE, updated_at = NOW() WHERE order_id = $1::uuid RETURNING *`, [id]);
    await audit(client, order, userId, { status: { old: 'SHIPPED', new: 'DELIVERED' } });
    return r.rows[0];
  });
};

const cancelOrder = async (id, reason, userId) => {
  const text = reason ? String(reason).trim() : '';
  if (text.length < 3) throw new AppError(400, 'Indica el motivo de la cancelación');
  if (text.length > 200) throw new AppError(400, 'El motivo no puede exceder 200 caracteres');

  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (!['DRAFT', 'CONFIRMED'].includes(order.status)) {
      throw new AppError(409, order.status === 'CANCELLED'
        ? 'La orden ya está cancelada'
        : 'No se puede cancelar una orden con envíos: usa "Cerrar pendiente" o registra una devolución');
    }

    if (order.status === 'CONFIRMED') {
      const lines = await loadLines(client, id);
      await lockWarehouses(client, [order.warehouse_id].filter(Boolean)).catch(() => {});
      for (const l of lines) {
        await client.query(`
          UPDATE inventory_stock SET quantity_reserved = GREATEST(quantity_reserved - $1, 0), last_updated = NOW()
          WHERE product_id = $2::uuid AND warehouse_id = $3::uuid
        `, [l.quantity_ordered, l.product_id, order.warehouse_id]);
      }
    }

    const r = await client.query(`
      UPDATE sales_orders SET status = 'CANCELLED', cancelled_at = NOW(), cancel_reason = $2, updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id, text]);
    await audit(client, order, userId, { status: { old: order.status, new: 'CANCELLED' }, cancel_reason: { old: null, new: text } });
    return r.rows[0];
  });
};

const returnOrder = async (id, { lines: requested, reason_code, notes } = {}, userId) => {
  if (!REASON_CODES.includes(reason_code)) throw new AppError(400, 'Indica el motivo de la devolución');
  if (!Array.isArray(requested) || requested.length === 0) throw new AppError(400, 'Indica qué se devuelve');

  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (!['PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED'].includes(order.status)) {
      throw new AppError(409, 'Solo se registran devoluciones de órdenes que ya tuvieron envíos');
    }
    await lockWarehouses(client, [order.warehouse_id]);
    const lines = await loadLines(client, id);
    const lineById = Object.fromEntries(lines.map((l) => [l.line_id, l]));

    const items = [];
    const seen = new Set();
    for (const s of requested) {
      const l = lineById[s.line_id];
      if (!l) throw new AppError(400, 'Una de las líneas no pertenece a esta orden');
      if (seen.has(s.line_id)) throw new AppError(400, 'No se puede repetir una línea en la misma devolución');
      seen.add(s.line_id);
      const quantity = round4(toNum(s.quantity));
      if (quantity === 0) continue;
      const returnable = round4(toNum(l.quantity_delivered) - toNum(l.quantity_returned));
      if (!(quantity > 0)) throw new AppError(400, 'Las cantidades a devolver deben ser mayores a 0');
      if (quantity > returnable + 1e-9) throw new AppError(400, `${l.sku}: solo se pueden devolver ${returnable} (enviado menos ya devuelto)`);
      items.push({ line: l, quantity });
    }
    if (items.length === 0) throw new AppError(400, 'Indica al menos una cantidad a devolver');

    const damaged = reason_code === 'DAMAGED';
    if (!damaged) {
      await assertWarehouseAccepts(client, order.warehouse_id, 'product');
      const volume = items.reduce((sum, { line, quantity }) => sum + toNum(line.volume_m3) * quantity, 0);
      await assertWarehouseCapacity(client, order.warehouse_id, volume);
    }

    const count = await client.query(`SELECT COUNT(*) AS n FROM sales_returns WHERE order_id = $1::uuid`, [id]);
    const returnNumber = `${order.order_number}-D${Number(count.rows[0].n) + 1}`;
    const ret = await client.query(`
      INSERT INTO sales_returns (return_id, order_id, return_number, reason_code, returned_by, notes)
      VALUES (gen_random_uuid(), $1::uuid, $2, $3, $4, $5) RETURNING return_id
    `, [id, returnNumber, reason_code, userId, notes || null]);

    for (const { line, quantity } of items) {
      let balance = await increaseStock(client, 'product', line.product_id, order.warehouse_id, quantity);
      await insertMovement(client, {
        product_id: line.product_id, category_id: line.category_id,
        warehouse_id: order.warehouse_id, movement_type: 'RETURN_CUSTOMER', quantity, balance_after: balance,
        unit_cost_at_time: line.standard_cost, reason_code, reference_type: 'SALE', reference_id: id,
        document_number: returnNumber, moved_by: userId, notes: notes || `Devolución ${returnNumber} de la orden ${order.order_number}`,
      });
      if (damaged) {
        balance = await decreaseStock(client, 'product', line.product_id, order.warehouse_id, quantity);
        await insertMovement(client, {
          product_id: line.product_id, category_id: line.category_id,
          warehouse_id: order.warehouse_id, movement_type: 'ADJUSTMENT_OUT', quantity, balance_after: balance,
          unit_cost_at_time: line.standard_cost, reason_code: 'DAMAGED', reference_type: 'SALE', reference_id: id,
          document_number: returnNumber, moved_by: userId, notes: `Baja automática: devolución ${returnNumber} dañada`,
        });
      }
      await client.query(`UPDATE sales_order_lines SET quantity_returned = quantity_returned + $2 WHERE line_id = $1::uuid`, [line.line_id, quantity]);
      await client.query(`INSERT INTO sales_return_lines (return_id, line_id, quantity) VALUES ($1::uuid, $2::uuid, $3)`, [ret.rows[0].return_id, line.line_id, quantity]);
    }

    await audit(client, order, userId, {
      return: { number: returnNumber, reason_code, items: items.map(({ line, quantity }) => ({ sku: line.sku, name: line.product_name, unit: line.unit_of_measure, quantity })) },
    });
    return { return_number: returnNumber };
  });
};

module.exports = {
  createOrder, updateOrder, confirmOrder, shipOrder, closePending, deliverOrder, cancelOrder, returnOrder,
};
