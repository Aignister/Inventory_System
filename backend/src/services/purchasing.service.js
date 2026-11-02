const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { ORIGINS, DEFAULT_TAX_RATE } = require('../constants/purchasing');
const {
  toNum, lockWarehouses, increaseStock, assertWarehouseCapacity, assertWarehouseAccepts, insertMovement,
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

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const lockOrder = async (client, id) => {
  const r = await client.query(`SELECT * FROM purchase_orders WHERE order_id = $1::uuid FOR UPDATE`, [id]);
  if (!r.rows[0]) throw new AppError(404, 'Orden de compra no encontrada');
  return r.rows[0];
};

const loadLines = async (client, orderId) => {
  const r = await client.query(`
    SELECT l.*, m.sku, m.name AS material_name, m.unit_of_measure, m.volume_m3, m.is_active AS material_active
    FROM purchase_order_lines l
    JOIN raw_materials m ON m.material_id = l.material_id
    WHERE l.order_id = $1::uuid
    ORDER BY m.name
    FOR UPDATE OF l
  `, [orderId]);
  return r.rows;
};

const audit = (client, order, userId, changes, action = 'UPDATE') =>
  logChange(client, { entityType: 'PURCHASE_ORDER', entityId: order.order_id, entityLabel: order.order_number, action, changes, userId });

const recalcTotals = async (client, orderId) => {
  const r = await client.query(`
    UPDATE purchase_orders po SET
      subtotal     = ROUND(t.gross, 2),
      tax_amount   = ROUND(ROUND(t.gross, 2) * po.tax_rate, 2),
      total_amount = ROUND(t.gross, 2) + ROUND(ROUND(t.gross, 2) * po.tax_rate, 2),
      updated_at   = NOW()
    FROM (
      SELECT COALESCE(SUM(quantity_ordered * unit_cost), 0) AS gross
      FROM purchase_order_lines WHERE order_id = $1::uuid
    ) t
    WHERE po.order_id = $1::uuid
    RETURNING po.*
  `, [orderId]);
  return r.rows[0];
};

const normalizeLines = (lines) => {
  if (!Array.isArray(lines) || lines.length === 0) throw new AppError(400, 'La orden debe tener al menos una línea de material');
  const seen = new Set();
  return lines.map((l) => {
    if (!l.material_id) throw new AppError(400, 'Cada línea requiere un material');
    if (seen.has(l.material_id)) throw new AppError(400, 'No se puede repetir el mismo material en más de una línea de la orden');
    seen.add(l.material_id);
    const quantity = round4(toNum(l.quantity_ordered));
    if (!(quantity > 0)) throw new AppError(400, 'La cantidad de cada línea debe ser mayor a 0');
    const hasCost = l.unit_cost !== undefined && l.unit_cost !== null && l.unit_cost !== '';
    const cost = hasCost ? toNum(l.unit_cost) : null;
    if (hasCost && !(cost >= 0)) throw new AppError(400, 'El costo unitario no puede ser negativo');
    return { material_id: l.material_id, quantity, cost };
  });
};

const insertLines = async (client, orderId, supplierId, lines) => {
  const ids = lines.map((l) => l.material_id);
  const mats = await client.query(`
    SELECT m.material_id, m.sku, m.unit_cost, m.is_active, ms.unit_cost AS supplier_cost
    FROM raw_materials m
    LEFT JOIN material_suppliers ms ON ms.material_id = m.material_id AND ms.supplier_id = $2::uuid
    WHERE m.material_id = ANY($1::uuid[])
  `, [ids, supplierId]);
  const byId = Object.fromEntries(mats.rows.map((m) => [m.material_id, m]));

  for (const l of lines) {
    const m = byId[l.material_id];
    if (!m) throw new AppError(400, 'Uno de los materiales especificados no existe');
    if (!m.is_active) throw new AppError(400, `El material ${m.sku} está desactivado`);
    const cost = l.cost ?? (m.supplier_cost !== null ? toNum(m.supplier_cost) : toNum(m.unit_cost));
    await client.query(`
      INSERT INTO purchase_order_lines (line_id, order_id, material_id, quantity_ordered, quantity_received, unit_cost)
      VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3, 0, $4)
    `, [orderId, l.material_id, l.quantity, cost]);
  }
};

const validateHeader = async (client, h) => {
  const supplier = await client.query(`SELECT name, is_active FROM suppliers WHERE supplier_id = $1::uuid`, [h.supplier_id]);
  if (!supplier.rows[0]) throw new AppError(400, 'El proveedor especificado no existe');
  if (!supplier.rows[0].is_active) throw new AppError(400, 'El proveedor está desactivado');

  let warehouseName = null;
  if (h.warehouse_id) {
    const wh = await client.query(`SELECT name, is_active, warehouse_type FROM warehouses WHERE warehouse_id = $1::uuid`, [h.warehouse_id]);
    if (!wh.rows[0]) throw new AppError(400, 'El almacén especificado no existe');
    if (!wh.rows[0].is_active) throw new AppError(400, 'El almacén está desactivado');
    if (wh.rows[0].warehouse_type === 'FINISHED_GOODS') throw new AppError(400, `El almacén "${wh.rows[0].name}" es de producto terminado y no recibe materia prima`);
    warehouseName = wh.rows[0].name;
  }
  if (h.origin && !ORIGINS.includes(h.origin)) throw new AppError(400, `Origen inválido. Válidos: ${ORIGINS.join(', ')}`);
  if (!(h.tax_rate >= 0 && h.tax_rate < 1)) throw new AppError(400, 'El IVA debe estar entre 0 y 99.99%');
  if (h.expected_date && h.order_date && h.expected_date < h.order_date) {
    throw new AppError(400, 'La fecha esperada no puede ser anterior a la fecha de la orden');
  }
  if (h.supplier_reference && String(h.supplier_reference).length > 60) throw new AppError(400, 'La referencia del proveedor no puede exceder 60 caracteres');
  return { supplierName: supplier.rows[0].name, warehouseName };
};

const defaultExpectedDate = async (client, orderId, supplierId, orderDate) => {
  const r = await client.query(`
    SELECT COALESCE(MAX(COALESCE(ms.lead_time_days, m.lead_time_days)), 0) AS days
    FROM purchase_order_lines l
    JOIN raw_materials m ON m.material_id = l.material_id
    LEFT JOIN material_suppliers ms ON ms.material_id = l.material_id AND ms.supplier_id = $2::uuid
    WHERE l.order_id = $1::uuid
  `, [orderId, supplierId]);
  const days = Number(r.rows[0].days);
  return days > 0 ? addDays(orderDate, days) : null;
};

const createOrder = async (data, userId) => {
  if (!data.supplier_id) throw new AppError(400, 'supplier_id es requerido');
  const lines = normalizeLines(data.lines);
  const header = {
    ...data,
    origin: data.origin || 'MANUAL',
    order_date: data.order_date || today(),
    expected_date: data.expected_date || null,
    tax_rate: data.tax_rate === undefined || data.tax_rate === '' ? DEFAULT_TAX_RATE : toNum(data.tax_rate),
  };

  return withTransaction(async (client) => {
    const names = await validateHeader(client, header);

    const seq = await client.query(`SELECT nextval('purchase_order_seq') AS n`);
    const orderNumber = `OC-${new Date().getFullYear()}-${String(seq.rows[0].n).padStart(5, '0')}`;

    const r = await client.query(`
      INSERT INTO purchase_orders (
        order_id, order_number, supplier_id, status, origin, order_date, expected_date,
        warehouse_id, supplier_reference, tax_rate, notes, created_by
      ) VALUES (gen_random_uuid(), $1, $2, 'DRAFT', $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `, [
      orderNumber, header.supplier_id, header.origin, header.order_date, header.expected_date,
      header.warehouse_id || null, header.supplier_reference || null, header.tax_rate, header.notes || null, userId,
    ]);
    let order = r.rows[0];
    await insertLines(client, order.order_id, header.supplier_id, lines);
    order = await recalcTotals(client, order.order_id);

    await audit(client, order, userId, {
      supplier: { old: null, new: names.supplierName },
      ...(names.warehouseName ? { warehouse: { old: null, new: names.warehouseName } } : {}),
      origin: { old: null, new: header.origin },
      total: { old: null, new: toNum(order.total_amount) },
      lines_count: { old: null, new: lines.length },
    }, 'CREATE');
    return order;
  });
};

const HEADER_FIELDS = ['supplier_id', 'warehouse_id', 'order_date', 'expected_date', 'supplier_reference', 'tax_rate', 'notes'];

const updateOrder = async (id, data, userId) => {
  return withTransaction(async (client) => {
    const before = await lockOrder(client, id);
    if (before.status !== 'DRAFT') throw new AppError(409, 'Solo se pueden editar órdenes en borrador');

    const merged = { ...before };
    for (const key of HEADER_FIELDS) if (data[key] !== undefined) merged[key] = data[key] === '' ? null : data[key];
    merged.tax_rate = toNum(merged.tax_rate);
    const orderDate = dateStr(merged.order_date);
    const expected = dateStr(merged.expected_date);
    const names = await validateHeader(client, { ...merged, order_date: orderDate, expected_date: expected });

    // Cambiar de proveedor sin mandar líneas nuevas dejaría costos del proveedor anterior.
    if (data.lines === undefined && merged.supplier_id !== before.supplier_id) {
      throw new AppError(400, 'Al cambiar de proveedor vuelve a indicar las líneas para actualizar los costos');
    }

    const oldTotal = toNum(before.total_amount);
    const changes = {};
    if (merged.supplier_id !== before.supplier_id) {
      const old = await client.query(`SELECT name FROM suppliers WHERE supplier_id = $1::uuid`, [before.supplier_id]);
      changes.supplier = { old: old.rows[0]?.name, new: names.supplierName };
    }
    if ((merged.warehouse_id || null) !== (before.warehouse_id || null)) {
      const old = before.warehouse_id
        ? (await client.query(`SELECT name FROM warehouses WHERE warehouse_id = $1::uuid`, [before.warehouse_id])).rows[0]?.name
        : null;
      changes.warehouse = { old: old || null, new: names.warehouseName };
    }
    for (const f of ['supplier_reference', 'notes']) {
      if ((before[f] || null) !== (merged[f] || null)) changes[f] = { old: before[f] || null, new: merged[f] || null };
    }
    if (toNum(before.tax_rate) !== merged.tax_rate) changes.tax_rate = { old: toNum(before.tax_rate), new: merged.tax_rate };
    if (dateStr(before.order_date) !== orderDate) changes.order_date = { old: dateStr(before.order_date), new: orderDate };
    if (dateStr(before.expected_date) !== expected) changes.expected_date = { old: dateStr(before.expected_date), new: expected };

    await client.query(`
      UPDATE purchase_orders SET supplier_id = $2, warehouse_id = $3, order_date = $4, expected_date = $5,
        supplier_reference = $6, tax_rate = $7, notes = $8
      WHERE order_id = $1::uuid
    `, [id, merged.supplier_id, merged.warehouse_id || null, orderDate, expected, merged.supplier_reference || null, merged.tax_rate, merged.notes || null]);

    if (data.lines !== undefined) {
      const lines = normalizeLines(data.lines);
      const oldCount = (await client.query(`SELECT COUNT(*) AS n FROM purchase_order_lines WHERE order_id = $1::uuid`, [id])).rows[0].n;
      await client.query(`DELETE FROM purchase_order_lines WHERE order_id = $1::uuid`, [id]);
      await insertLines(client, id, merged.supplier_id, lines);
      if (Number(oldCount) !== lines.length) changes.lines_count = { old: Number(oldCount), new: lines.length };
      changes.lines_edited = { old: null, new: true };
    }

    const order = await recalcTotals(client, id);
    if (toNum(order.total_amount) !== oldTotal) changes.total = { old: oldTotal, new: toNum(order.total_amount) };
    if (Object.keys(changes).length > 0) await audit(client, order, userId, changes);
    return order;
  });
};

const sendOrder = async (id, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (order.status !== 'DRAFT') throw new AppError(409, `Solo se puede enviar al proveedor una orden en borrador (estado actual: ${order.status})`);
    const lines = await loadLines(client, id);
    if (lines.length === 0) throw new AppError(400, 'La orden no tiene líneas');
    const inactive = lines.filter((l) => !l.material_active).map((l) => l.sku);
    if (inactive.length > 0) throw new AppError(409, `Hay materiales desactivados en la orden: ${inactive.join(', ')}`);
    const supplier = await client.query(`SELECT is_active FROM suppliers WHERE supplier_id = $1::uuid`, [order.supplier_id]);
    if (!supplier.rows[0]?.is_active) throw new AppError(409, 'El proveedor está desactivado');

    const changes = { status: { old: 'DRAFT', new: 'ORDERED' } };
    let expected = dateStr(order.expected_date);
    if (!expected) {
      expected = await defaultExpectedDate(client, id, order.supplier_id, dateStr(order.order_date));
      if (expected) changes.expected_date = { old: null, new: expected };
    }
    const r = await client.query(`
      UPDATE purchase_orders SET status = 'ORDERED', expected_date = $2, updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id, expected]);
    await audit(client, order, userId, changes);
    return r.rows[0];
  });
};

const refreshSupplierOnTime = async (client, supplierId) => {
  await client.query(`
    UPDATE suppliers s SET on_time_delivery_rate = t.rate, updated_at = NOW()
    FROM (
      SELECT ROUND(AVG(CASE WHEN received_date <= expected_date THEN 1.0 ELSE 0.0 END), 3) AS rate
      FROM purchase_orders
      WHERE supplier_id = $1::uuid AND status = 'RECEIVED' AND expected_date IS NOT NULL AND received_date IS NOT NULL
    ) t
    WHERE s.supplier_id = $1::uuid AND t.rate IS NOT NULL
  `, [supplierId]);
};

const receiveOrder = async (id, { lines: requested, warehouse_id, supplier_document, notes } = {}, userId) => {
  if (supplier_document && String(supplier_document).length > 60) throw new AppError(400, 'El documento del proveedor no puede exceder 60 caracteres');

  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (!['ORDERED', 'PARTIALLY_RECEIVED'].includes(order.status)) {
      throw new AppError(409, order.status === 'DRAFT'
        ? 'La orden aún no se ha enviado al proveedor'
        : `No se puede recibir una orden en estado ${order.status}`);
    }
    const warehouseId = warehouse_id || order.warehouse_id;
    if (!warehouseId) throw new AppError(400, 'Indica el almacén donde se recibe el material');
    await lockWarehouses(client, [warehouseId]);
    await assertWarehouseAccepts(client, warehouseId, 'material');

    const lines = await loadLines(client, id);
    const toReceive = requested === undefined
      ? lines.map((l) => ({ line_id: l.line_id, quantity: round4(toNum(l.quantity_ordered) - toNum(l.quantity_received)) }))
      : requested;
    const lineById = Object.fromEntries(lines.map((l) => [l.line_id, l]));
    const items = [];
    const seen = new Set();
    for (const s of toReceive) {
      const l = lineById[s.line_id];
      if (!l) throw new AppError(400, 'Una de las líneas no pertenece a esta orden');
      if (seen.has(s.line_id)) throw new AppError(400, 'No se puede repetir una línea en la misma recepción');
      seen.add(s.line_id);
      const quantity = round4(toNum(s.quantity));
      if (quantity === 0) continue;
      const pending = round4(toNum(l.quantity_ordered) - toNum(l.quantity_received));
      if (!(quantity > 0)) throw new AppError(400, 'Las cantidades a recibir deben ser mayores a 0');
      if (quantity > pending + 1e-9) throw new AppError(400, `${l.sku}: solo quedan ${pending} por recibir`);
      items.push({ line: l, quantity });
    }
    if (items.length === 0) throw new AppError(400, 'Indica al menos una cantidad a recibir');

    const volume = items.reduce((sum, { line, quantity }) => sum + toNum(line.volume_m3) * quantity, 0);
    await assertWarehouseCapacity(client, warehouseId, volume);

    const count = await client.query(`SELECT COUNT(*) AS n FROM purchase_receipts WHERE order_id = $1::uuid`, [id]);
    const receiptNumber = `${order.order_number}-R${Number(count.rows[0].n) + 1}`;
    const receipt = await client.query(`
      INSERT INTO purchase_receipts (receipt_id, order_id, receipt_number, warehouse_id, supplier_document, received_by, notes)
      VALUES (gen_random_uuid(), $1::uuid, $2, $3::uuid, $4, $5, $6) RETURNING receipt_id
    `, [id, receiptNumber, warehouseId, supplier_document || null, userId, notes || null]);

    for (const { line, quantity } of items) {
      const balance = await increaseStock(client, 'material', line.material_id, warehouseId, quantity);
      await client.query(`UPDATE purchase_order_lines SET quantity_received = quantity_received + $2 WHERE line_id = $1::uuid`, [line.line_id, quantity]);
      await client.query(`INSERT INTO purchase_receipt_lines (receipt_id, line_id, quantity) VALUES ($1::uuid, $2::uuid, $3)`, [receipt.rows[0].receipt_id, line.line_id, quantity]);
      await insertMovement(client, {
        material_id: line.material_id, warehouse_id: warehouseId, movement_type: 'RECEIPT', quantity, balance_after: balance,
        unit_cost_at_time: line.unit_cost, reference_type: 'PURCHASE', reference_id: id,
        document_number: supplier_document || receiptNumber, moved_by: userId,
        notes: notes || `Recepción ${receiptNumber} de la orden ${order.order_number}`,
      });
    }

    const remaining = await client.query(
      `SELECT COALESCE(SUM(quantity_ordered - quantity_received), 0) AS n FROM purchase_order_lines WHERE order_id = $1::uuid`, [id]);
    const complete = Number(remaining.rows[0].n) <= 0;
    const newStatus = complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
    const r = await client.query(`
      UPDATE purchase_orders SET status = $2, received_date = CASE WHEN $3::boolean THEN CURRENT_DATE ELSE received_date END, updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id, newStatus, complete]);
    if (complete) await refreshSupplierOnTime(client, order.supplier_id);

    await audit(client, order, userId, {
      status: { old: order.status, new: newStatus },
      receipt: {
        number: receiptNumber, supplier_document: supplier_document || null,
        items: items.map(({ line, quantity }) => ({ sku: line.sku, name: line.material_name, unit: line.unit_of_measure, quantity })),
      },
    });
    return { order: r.rows[0], receipt_number: receiptNumber };
  });
};

const closePending = async (id, userId) => {
  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (order.status !== 'PARTIALLY_RECEIVED') throw new AppError(409, 'Solo se puede cerrar lo pendiente de una orden con recepción parcial');
    const lines = await loadLines(client, id);

    const notReceived = [];
    for (const l of lines) {
      const pending = round4(toNum(l.quantity_ordered) - toNum(l.quantity_received));
      if (pending <= 0) continue;
      notReceived.push({ sku: l.sku, name: l.material_name, unit: l.unit_of_measure, quantity: pending });
      if (toNum(l.quantity_received) > 0) {
        await client.query(`UPDATE purchase_order_lines SET quantity_ordered = quantity_received WHERE line_id = $1::uuid`, [l.line_id]);
      } else {
        await client.query(`DELETE FROM purchase_order_lines WHERE line_id = $1::uuid`, [l.line_id]);
      }
    }

    await recalcTotals(client, id);
    const r = await client.query(`
      UPDATE purchase_orders SET status = 'RECEIVED', received_date = CURRENT_DATE, updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id]);
    await refreshSupplierOnTime(client, order.supplier_id);
    await audit(client, order, userId, {
      status: { old: 'PARTIALLY_RECEIVED', new: 'RECEIVED' },
      closed_short: { items: notReceived, total: { old: toNum(order.total_amount), new: toNum(r.rows[0].total_amount) } },
    });
    return r.rows[0];
  });
};

const cancelOrder = async (id, reason, userId) => {
  const text = reason ? String(reason).trim() : '';
  if (text.length < 3) throw new AppError(400, 'Indica el motivo de la cancelación');
  if (text.length > 200) throw new AppError(400, 'El motivo no puede exceder 200 caracteres');

  return withTransaction(async (client) => {
    const order = await lockOrder(client, id);
    if (!['DRAFT', 'ORDERED'].includes(order.status)) {
      throw new AppError(409, order.status === 'CANCELLED'
        ? 'La orden ya está cancelada'
        : 'No se puede cancelar una orden con recepciones: usa "Cerrar pendiente"');
    }
    const r = await client.query(`
      UPDATE purchase_orders SET status = 'CANCELLED', cancelled_at = NOW(), cancel_reason = $2, updated_at = NOW()
      WHERE order_id = $1::uuid RETURNING *
    `, [id, text]);
    await audit(client, order, userId, { status: { old: order.status, new: 'CANCELLED' }, cancel_reason: { old: null, new: text } });
    return r.rows[0];
  });
};

module.exports = { createOrder, updateOrder, sendOrder, receiveOrder, closePending, cancelOrder };
