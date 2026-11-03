const crypto   = require('crypto');
const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { MOVEMENT_TYPES, INBOUND_TYPES, REASON_CODES } = require('../constants/movements');
const {
  toNum, lockWarehouses, lockStock, increaseStock, decreaseStock,
  assertWarehouseCapacity, assertWarehouseAccepts, insertMovement,
} = require('./inventory.service');

const loadItem = async (client, kind, itemId) => {
  const result = kind === 'product'
    ? await client.query(
        `SELECT sku, name, volume_m3, category_id, standard_cost AS cost, is_active FROM products WHERE product_id = $1::uuid`,
        [itemId])
    : await client.query(
        `SELECT sku, name, volume_m3, NULL::uuid AS category_id, unit_cost AS cost, is_active FROM raw_materials WHERE material_id = $1::uuid`,
        [itemId]);
  const item = result.rows[0];
  const label = kind === 'product' ? 'producto' : 'material';
  if (!item) throw new AppError(400, `El ${label} especificado no existe`);
  if (!item.is_active) throw new AppError(400, `El ${label} está desactivado`);
  return { sku: item.sku, name: item.name, volume: toNum(item.volume_m3), categoryId: item.category_id, cost: toNum(item.cost) };
};

const createMovement = async (data, user_id) => {
  const {
    product_id, material_id, warehouse_id, warehouse_dest_id,
    movement_type, reason_code, notes,
  } = data;
  const quantity = toNum(data.quantity);

  if (!MOVEMENT_TYPES.includes(movement_type)) throw new AppError(400, `Tipo inválido. Válidos: ${MOVEMENT_TYPES.join(', ')}`);
  if (!(quantity > 0)) throw new AppError(400, 'La cantidad debe ser mayor a 0');
  if (reason_code && !REASON_CODES.includes(reason_code)) throw new AppError(400, `Motivo inválido. Válidos: ${REASON_CODES.join(', ')}`);

  const kind   = product_id ? 'product' : 'material';
  const itemId = product_id || material_id;

  if (movement_type === 'RETURN_CUSTOMER') {
    throw new AppError(400, 'Las devoluciones de cliente se registran desde la orden de venta (módulo Ventas)');
  }
  if (movement_type === 'RETURN_SUPPLIER' && kind !== 'material') throw new AppError(400, 'La devolución a proveedor aplica solo a materiales');
  if ((movement_type === 'ADJUSTMENT_IN' || movement_type === 'ADJUSTMENT_OUT') && !reason_code) {
    throw new AppError(400, 'Los ajustes requieren un motivo');
  }
  if (movement_type === 'TRANSFER') {
    throw new AppError(400, 'Las transferencias se registran desde el detalle del almacén (pestaña Transferir)');
  }
  if (warehouse_dest_id) throw new AppError(400, 'warehouse_dest_id solo aplica a transferencias');

  const documentNumber = data.document_number ? String(data.document_number).trim() : null;
  if (documentNumber && documentNumber.length > 50) throw new AppError(400, 'El folio del documento no puede exceder 50 caracteres');

  return withTransaction(async (client) => {
    await lockWarehouses(client, [warehouse_id]);
    const item = await loadItem(client, kind, itemId);

    const isInbound = INBOUND_TYPES.includes(movement_type);
    if (isInbound) {
      await assertWarehouseAccepts(client, warehouse_id, kind);
      await assertWarehouseCapacity(client, warehouse_id, item.volume * quantity);
    }

    let balance;

    if (isInbound) {
      balance = await increaseStock(client, kind, itemId, warehouse_id, quantity, { touchEntry: movement_type !== 'ADJUSTMENT_IN' });
    } else {
      const stock = await lockStock(client, kind, itemId, warehouse_id);
      if (stock.available < quantity) {
        throw new AppError(400, `Stock insuficiente. Disponible: ${stock.available}`);
      }
      balance = await decreaseStock(client, kind, itemId, warehouse_id, quantity, { touchExit: movement_type === 'ISSUE' });
    }

    const unitCost = movement_type === 'RECEIPT' && data.unit_cost_at_time != null && data.unit_cost_at_time !== ''
      ? toNum(data.unit_cost_at_time)
      : item.cost;

    return insertMovement(client, {
      product_id, material_id, category_id: item.categoryId,
      warehouse_id, movement_type, reason_code,
      quantity, balance_after: balance,
      unit_cost_at_time: unitCost, reference_type: 'MANUAL', document_number: documentNumber,
      moved_by: user_id, notes,
    });
  });
};

const createProductionTx = async (client, { product_id, warehouse_id, materials_warehouse_id, notes, quantity: rawQty }, user_id) => {
  const quantity = toNum(rawQty);
  if (!(quantity > 0)) throw new AppError(400, 'La cantidad a producir debe ser mayor a 0');
  if (!product_id || !warehouse_id) throw new AppError(400, 'Producto y almacén son requeridos');
  const sourceWarehouse = materials_warehouse_id || warehouse_id;
  const sameWarehouse   = sourceWarehouse === warehouse_id;

  await lockWarehouses(client, [warehouse_id, sourceWarehouse]);
  const product = await loadItem(client, 'product', product_id);

  const bomResult = await client.query(`
    SELECT b.material_id, b.quantity_required,
           r.name AS material_name, r.sku AS material_sku,
           r.volume_m3, r.unit_cost
    FROM bill_of_materials b
    JOIN raw_materials r ON r.material_id = b.material_id
    WHERE b.product_id = $1::uuid
    ORDER BY b.material_id
  `, [product_id]);
  const bom = bomResult.rows;
  if (bom.length === 0) {
    throw new AppError(400, 'Este producto no tiene una receta (BOM) definida — no se puede registrar producción automática');
  }

  const shortages = [];
  let consumedVolume = 0;
  for (const item of bom) {
    item.required = Math.round(toNum(item.quantity_required) * quantity * 1e4) / 1e4;
    consumedVolume += item.required * toNum(item.volume_m3);
    const stock = await lockStock(client, 'material', item.material_id, sourceWarehouse);
    if (stock.available < item.required) {
      shortages.push(`${item.material_sku} (${item.material_name}): requiere ${item.required}, disponible ${stock.available}`);
    }
  }
  if (shortages.length > 0) {
    throw new AppError(400, `Materiales insuficientes para producir esta cantidad: ${shortages.join('; ')}`);
  }

  const netVolume = product.volume * quantity - (sameWarehouse ? consumedVolume : 0);
  await assertWarehouseAccepts(client, warehouse_id, 'product');
  await assertWarehouseCapacity(client, warehouse_id, netVolume);

  const outputBalance = await increaseStock(client, 'product', product_id, warehouse_id, quantity, { touchEntry: true });
  const entry = await insertMovement(client, {
    product_id, category_id: product.categoryId,
    warehouse_id, movement_type: 'RECEIPT', quantity,
    balance_after: outputBalance, unit_cost_at_time: product.cost,
    reference_type: 'PRODUCTION', moved_by: user_id,
    notes: notes || `Producción de ${quantity} unidad(es)`,
  });

  const consumed = [];
  for (const item of bom) {
    const balance = await decreaseStock(client, 'material', item.material_id, sourceWarehouse, item.required);
    consumed.push(await insertMovement(client, {
      material_id: item.material_id,
      warehouse_id: sourceWarehouse, movement_type: 'ISSUE', quantity: item.required,
      balance_after: balance, unit_cost_at_time: toNum(item.unit_cost),
      reference_type: 'PRODUCTION', reference_id: entry.movement_id, moved_by: user_id,
      notes: `Consumo automático de BOM por producción de ${quantity} unidad(es) de producto`,
    }));
  }

  return { movement: entry, consumed };
};

const createProduction = (data, user_id) => withTransaction((client) => createProductionTx(client, data, user_id));

const createTransfer = async ({ warehouse_id, warehouse_dest_id, items, notes }, user_id) => {
  if (!warehouse_id || !warehouse_dest_id) throw new AppError(400, 'Origen y destino son requeridos');
  if (warehouse_id === warehouse_dest_id) throw new AppError(400, 'El almacén destino debe ser distinto al origen');
  if (!Array.isArray(items) || items.length === 0) throw new AppError(400, 'Debes incluir al menos un ítem a transferir');

  const seen = new Set();
  const normalized = items.map((it) => {
    if (!!it.product_id === !!it.material_id) throw new AppError(400, 'Cada ítem debe indicar product_id o material_id (solo uno)');
    const qty = toNum(it.quantity);
    if (!(qty > 0)) throw new AppError(400, 'La cantidad de cada ítem debe ser mayor a 0');
    const kind = it.product_id ? 'product' : 'material';
    const id = it.product_id || it.material_id;
    if (seen.has(`${kind}:${id}`)) throw new AppError(400, 'No se puede repetir un ítem en la misma transferencia');
    seen.add(`${kind}:${id}`);
    return { kind, id, qty };
  }).sort((a, b) => (a.id < b.id ? -1 : 1));

  return withTransaction(async (client) => {
    await lockWarehouses(client, [warehouse_id, warehouse_dest_id]);

    const shortages = [];
    let totalVolume = 0;
    for (const it of normalized) {
      it.info = await loadItem(client, it.kind, it.id);
      await assertWarehouseAccepts(client, warehouse_dest_id, it.kind);
      totalVolume += it.info.volume * it.qty;
      const stock = await lockStock(client, it.kind, it.id, warehouse_id);
      if (stock.available < it.qty) {
        shortages.push(`${it.info.sku} (${it.info.name}): solicitado ${it.qty}, disponible ${stock.available}`);
      }
    }
    if (shortages.length > 0) throw new AppError(400, `Stock insuficiente en el almacén origen: ${shortages.join('; ')}`);

    await assertWarehouseCapacity(client, warehouse_dest_id, totalVolume);

    const transferId = crypto.randomUUID();
    const movements = [];
    for (const it of normalized) {
      const balance     = await decreaseStock(client, it.kind, it.id, warehouse_id, it.qty);
      const balanceDest = await increaseStock(client, it.kind, it.id, warehouse_dest_id, it.qty);
      movements.push(await insertMovement(client, {
        product_id:  it.kind === 'product'  ? it.id : null,
        material_id: it.kind === 'material' ? it.id : null,
        category_id: it.info.categoryId,
        warehouse_id, warehouse_dest_id, movement_type: 'TRANSFER', quantity: it.qty,
        balance_after: balance, balance_after_dest: balanceDest, unit_cost_at_time: it.info.cost,
        reference_type: 'TRANSFER', reference_id: transferId, moved_by: user_id, notes,
      }));
    }

    return { transfer_id: transferId, movements };
  });
};

module.exports = { createMovement, createProduction, createProductionTx, createTransfer };
