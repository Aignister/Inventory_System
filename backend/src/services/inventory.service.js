const AppError = require('../utils/AppError');

const ITEM = {
  product:  { table: 'inventory_stock', col: 'product_id' },
  material: { table: 'material_stock',  col: 'material_id' },
};

const toNum = (v) => parseFloat(v || 0);

const lockWarehouses = async (client, ids) => {
  const unique = [...new Set(ids.filter(Boolean))];
  const result = await client.query(
    `SELECT warehouse_id, is_active FROM warehouses
     WHERE warehouse_id = ANY($1::uuid[])
     ORDER BY warehouse_id
     FOR UPDATE`,
    [unique]
  );
  if (result.rows.length !== unique.length) {
    throw new AppError(400, 'El almacén especificado no existe');
  }
  if (result.rows.some((w) => !w.is_active)) {
    throw new AppError(400, 'No se puede operar con un almacén desactivado');
  }
};

const lockStock = async (client, kind, itemId, warehouseId) => {
  const { table, col } = ITEM[kind];
  const result = await client.query(
    `SELECT quantity_on_hand, quantity_reserved, quantity_available
     FROM ${table} WHERE ${col} = $1::uuid AND warehouse_id = $2::uuid
     FOR UPDATE`,
    [itemId, warehouseId]
  );
  const row = result.rows[0];
  return {
    onHand:    toNum(row?.quantity_on_hand),
    reserved:  toNum(row?.quantity_reserved),
    available: toNum(row?.quantity_available),
  };
};

const increaseStock = async (client, kind, itemId, warehouseId, qty, { touchEntry = false } = {}) => {
  const { table, col } = ITEM[kind];
  const entryCol = kind === 'product' && touchEntry ? ', last_entry_at' : '';
  const entryVal = kind === 'product' && touchEntry ? ', NOW()' : '';
  const entrySet = kind === 'product' && touchEntry ? ', last_entry_at = NOW()' : '';

  const result = await client.query(`
    INSERT INTO ${table} (${col}, warehouse_id, quantity_on_hand, last_updated${entryCol})
    VALUES ($1::uuid, $2::uuid, $3, NOW()${entryVal})
    ON CONFLICT (${col}, warehouse_id)
    DO UPDATE SET
      quantity_on_hand = ${table}.quantity_on_hand + EXCLUDED.quantity_on_hand,
      last_updated     = NOW()${entrySet}
    RETURNING quantity_on_hand
  `, [itemId, warehouseId, qty]);
  return toNum(result.rows[0].quantity_on_hand);
};

const decreaseStock = async (client, kind, itemId, warehouseId, qty, { touchExit = false, consumeReservation = false } = {}) => {
  const { table, col } = ITEM[kind];
  const reservedSet = consumeReservation ? ', quantity_reserved = quantity_reserved - $1' : '';
  const exitSet     = kind === 'product' && touchExit ? ', last_exit_at = NOW()' : '';

  const result = await client.query(`
    UPDATE ${table} SET
      quantity_on_hand = quantity_on_hand - $1,
      last_updated     = NOW()${reservedSet}${exitSet}
    WHERE ${col} = $2::uuid AND warehouse_id = $3::uuid
    RETURNING quantity_on_hand
  `, [qty, itemId, warehouseId]);
  if (!result.rows[0]) throw new AppError(400, 'No existe stock del ítem en el almacén indicado');
  return toNum(result.rows[0].quantity_on_hand);
};

const assertWarehouseCapacity = async (client, warehouseId, incomingVolume) => {
  if (!(incomingVolume > 0)) return;

  const result = await client.query(
    `SELECT capacity_m3, occupied_volume_m3 FROM v_warehouse_occupancy WHERE warehouse_id = $1::uuid`,
    [warehouseId]
  );
  const row = result.rows[0];
  if (!row) throw new AppError(400, 'El almacén especificado no existe o está desactivado');

  const capacity = toNum(row.capacity_m3);
  const occupied = toNum(row.occupied_volume_m3);
  if (occupied + incomingVolume > capacity + 1e-9) {
    throw new AppError(400,
      `Capacidad insuficiente en el almacén. Capacidad útil: ${capacity.toFixed(3)} m³, ` +
      `ocupado: ${occupied.toFixed(3)} m³, el movimiento requiere ${incomingVolume.toFixed(3)} m³ adicionales.`
    );
  }
};

const assertWarehouseAccepts = async (client, warehouseId, kind) => {
  const result = await client.query(
    `SELECT name, warehouse_type FROM warehouses WHERE warehouse_id = $1::uuid`,
    [warehouseId]
  );
  const wh = result.rows[0];
  if (!wh) throw new AppError(400, 'El almacén especificado no existe');
  if (wh.warehouse_type === 'RAW_MATERIAL' && kind === 'product') {
    throw new AppError(400, `El almacén "${wh.name}" es de materia prima y no admite productos terminados`);
  }
  if (wh.warehouse_type === 'FINISHED_GOODS' && kind === 'material') {
    throw new AppError(400, `El almacén "${wh.name}" es de producto terminado y no admite materia prima`);
  }
};

const insertMovement = async (client, m) => {
  const result = await client.query(`
    INSERT INTO inventory_movements (
      movement_id, product_id, material_id, category_id,
      warehouse_id, warehouse_dest_id, movement_type, reason_code,
      quantity, balance_after, balance_after_dest, unit_cost_at_time,
      reference_type, reference_id, document_number, moved_at, moved_by, notes
    ) VALUES (
      gen_random_uuid(), $1, $2, $3,
      $4, $5, $6, $7,
      $8, $9, $10, $11,
      $12, $13, $14, NOW(), $15, $16
    )
    RETURNING *
  `, [
    m.product_id || null, m.material_id || null, m.category_id || null,
    m.warehouse_id, m.warehouse_dest_id || null, m.movement_type, m.reason_code || null,
    m.quantity, m.balance_after ?? null, m.balance_after_dest ?? null, m.unit_cost_at_time ?? null,
    m.reference_type || 'MANUAL', m.reference_id || null, m.document_number || null, m.moved_by || null, m.notes || null,
  ]);
  return result.rows[0];
};

module.exports = {
  toNum, lockWarehouses, lockStock, increaseStock, decreaseStock,
  assertWarehouseCapacity, assertWarehouseAccepts, insertMovement,
};
