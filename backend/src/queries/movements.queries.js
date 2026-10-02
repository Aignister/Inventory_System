const pool = require('../config/db');

const getAllMovements = async ({ product_id, warehouse_id, movement_type, date_from, date_to, limit = 100 } = {}) => {
  const conditions = [];
  const params = [];
  let i = 1;

  if (product_id)    { conditions.push(`m.product_id = $${i++}`);    params.push(product_id); }
  if (warehouse_id)  { conditions.push(`m.warehouse_id = $${i++}`);  params.push(warehouse_id); }
  if (movement_type) { conditions.push(`m.movement_type = $${i++}`); params.push(movement_type); }
  if (date_from)     { conditions.push(`m.moved_at >= $${i++}`);     params.push(date_from); }
  if (date_to)       { conditions.push(`m.moved_at <= $${i++}`);     params.push(date_to); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit);

  const result = await pool.query(`
    SELECT
      m.movement_id,
      m.movement_type,
      m.quantity,
      m.unit_cost_at_time,
      m.reference_type,
      m.reference_id,
      m.moved_at,
      m.notes,
      p.name         AS product_name,
      p.sku          AS product_sku,
      r.name         AS material_name,
      r.sku          AS material_sku,
      pc.name        AS category_at_movement,
      w.name         AS warehouse,
      w.code         AS warehouse_code,
      wd.name        AS warehouse_dest,
      u.first_name || ' ' || u.last_name AS moved_by
    FROM inventory_movements m
    LEFT JOIN products          p  ON p.product_id    = m.product_id
    LEFT JOIN raw_materials     r  ON r.material_id   = m.material_id
    LEFT JOIN product_categories pc ON pc.category_id  = m.category_id
    JOIN      warehouses        w  ON w.warehouse_id  = m.warehouse_id
    LEFT JOIN warehouses        wd ON wd.warehouse_id = m.warehouse_dest_id
    LEFT JOIN users             u  ON u.user_id       = m.moved_by
    ${where}
    ORDER BY m.moved_at DESC
    LIMIT $${i}
  `, params);
  return result.rows;
};

const assertWarehouseCapacity = async (client, warehouseId, volumePerUnit, incomingQuantity) => {
  if (!volumePerUnit || volumePerUnit <= 0) return;

  const result = await client.query(`
    SELECT
      w.total_capacity_m3,
      COALESCE((
        SELECT SUM(p.volume_m3 * s.quantity_on_hand)
        FROM inventory_stock s JOIN products p ON p.product_id = s.product_id
        WHERE s.warehouse_id = w.warehouse_id
      ), 0)
      +
      COALESCE((
        SELECT SUM(r.volume_m3 * s.quantity_on_hand)
        FROM material_stock s JOIN raw_materials r ON r.material_id = s.material_id
        WHERE s.warehouse_id = w.warehouse_id
      ), 0) AS occupied_volume_m3
    FROM warehouses w
    WHERE w.warehouse_id = $1
  `, [warehouseId]);

  const row = result.rows[0];
  const totalCapacity    = parseFloat(row.total_capacity_m3);
  const occupied         = parseFloat(row.occupied_volume_m3);
  const incomingVolume   = volumePerUnit * incomingQuantity;
  const projected        = occupied + incomingVolume;

  if (projected > totalCapacity) {
    throw {
      status: 400,
      message: `Capacidad insuficiente en el almacén destino. Capacidad total: ${totalCapacity.toFixed(3)} m³, ` +
        `ocupado actual: ${occupied.toFixed(3)} m³, este movimiento requiere ${incomingVolume.toFixed(3)} m³ adicionales.`,
    };
  }
};

const createMovement = async (data, user_id) => {
  const {
    product_id, material_id, warehouse_id, warehouse_dest_id,
    movement_type, quantity, unit_cost_at_time,
    reference_type, reference_id, notes,
  } = data;

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const warehouseIds = warehouse_dest_id ? [warehouse_id, warehouse_dest_id] : [warehouse_id];
    await client.query(
      `SELECT warehouse_id FROM warehouses WHERE warehouse_id = ANY($1::uuid[]) FOR UPDATE`,
      [warehouseIds]
    );

    const isProduct = !!product_id;
    const itemId    = isProduct ? product_id : material_id;

    const entersWarehouse =
      movement_type  === 'ENTRY' ||
      movement_type  === 'TRANSFER' ||
      (movement_type === 'RETURN' && isProduct);

    let volumePerUnit = null;
    let categoryId = null;

    if (isProduct) {
      const productInfoResult = await client.query(
        `SELECT volume_m3, category_id FROM products WHERE product_id = $1`,
        [itemId]
      );
      const info = productInfoResult.rows[0];
      categoryId = info?.category_id || null;
      if (entersWarehouse) {
        volumePerUnit = info?.volume_m3 ? parseFloat(info.volume_m3) : null;
      }
    } else if (entersWarehouse) {
      const volResult = await client.query(
        `SELECT volume_m3 FROM raw_materials WHERE material_id = $1`,
        [itemId]
      );
      volumePerUnit = volResult.rows[0]?.volume_m3 ? parseFloat(volResult.rows[0].volume_m3) : null;
    }

    if (movement_type === 'ENTRY' || (movement_type === 'RETURN' && isProduct)) {
      await assertWarehouseCapacity(client, warehouse_id, volumePerUnit, quantity);
    }
    if (movement_type === 'TRANSFER' && warehouse_dest_id) {
      await assertWarehouseCapacity(client, warehouse_dest_id, volumePerUnit, quantity);
    }

    if (movement_type === 'RETURN' && isProduct) {
      const returnableResult = await client.query(`
        SELECT
          COALESCE(SUM(CASE WHEN movement_type = 'EXIT' THEN quantity ELSE 0 END), 0) -
          COALESCE(SUM(CASE WHEN movement_type = 'RETURN' THEN quantity ELSE 0 END), 0) AS returnable
        FROM inventory_movements
        WHERE product_id = $1 AND warehouse_id = $2
      `, [itemId, warehouse_id]);
      const returnable = parseFloat(returnableResult.rows[0]?.returnable || 0);
      if (parseFloat(quantity) > returnable) {
        await client.query('ROLLBACK');
        throw {
          status: 400,
          message: `No se puede devolver más de lo vendido y pendiente de devolución en este almacén. Disponible para devolución: ${returnable}`,
        };
      }
    }

    const movResult = await client.query(`
      INSERT INTO inventory_movements (
        movement_id, product_id, material_id, warehouse_id, warehouse_dest_id,
        movement_type, quantity, unit_cost_at_time, category_id,
        reference_type, reference_id, moved_at, moved_by, notes
      ) VALUES (
        gen_random_uuid(), $1, $2, $3, $4,
        $5, $6, $7, $8,
        $9, $10, NOW(), $11, $12
      )
      RETURNING *
    `, [
      product_id || null, material_id || null, warehouse_id, warehouse_dest_id || null,
      movement_type, quantity, unit_cost_at_time || null, categoryId,
      reference_type || 'MANUAL', reference_id || null, user_id, notes || null,
    ]);

    const movement = movResult.rows[0];

    const incrementStock = async (warehouseId, qty) => {
      if (isProduct) {
        await client.query(`
          INSERT INTO inventory_stock (product_id, warehouse_id, quantity_on_hand, last_entry_at)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (product_id, warehouse_id)
          DO UPDATE SET
            quantity_on_hand = inventory_stock.quantity_on_hand + $3,
            last_entry_at    = NOW(),
            last_updated     = NOW()
        `, [itemId, warehouseId, qty]);
      } else {
        await client.query(`
          INSERT INTO material_stock (material_id, warehouse_id, quantity_on_hand, last_updated)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (material_id, warehouse_id)
          DO UPDATE SET
            quantity_on_hand = material_stock.quantity_on_hand + $3,
            last_updated     = NOW()
        `, [itemId, warehouseId, qty]);
      }
    };

    const decrementStock = async (warehouseId, qty) => {
      if (isProduct) {
        await client.query(`
          UPDATE inventory_stock SET
            quantity_on_hand = quantity_on_hand - $1,
            last_exit_at     = NOW(),
            last_updated     = NOW()
          WHERE product_id   = $2 AND warehouse_id = $3
        `, [qty, itemId, warehouseId]);
      } else {
        await client.query(`
          UPDATE material_stock SET
            quantity_on_hand = quantity_on_hand - $1,
            last_updated     = NOW()
          WHERE material_id  = $2 AND warehouse_id = $3
        `, [qty, itemId, warehouseId]);
      }
    };

    const getAvailable = async (warehouseId) => {
      const table  = isProduct ? 'inventory_stock' : 'material_stock';
      const col    = isProduct ? 'product_id' : 'material_id';
      const result = await client.query(`
        SELECT quantity_available FROM ${table}
        WHERE ${col} = $1 AND warehouse_id = $2
      `, [itemId, warehouseId]);
      return result.rows[0]?.quantity_available || 0;
    };

    if (movement_type === 'ENTRY') {
      await incrementStock(warehouse_id, quantity);

    } else if (movement_type === 'EXIT') {
      const available = await getAvailable(warehouse_id);
      if (parseFloat(available) < parseFloat(quantity)) {
        await client.query('ROLLBACK');
        throw { status: 400, message: `Stock insuficiente. Disponible: ${available}` };
      }
      await decrementStock(warehouse_id, quantity);

    } else if (movement_type === 'RETURN') {
      if (isProduct) {
        await incrementStock(warehouse_id, quantity);
      } else {
        const available = await getAvailable(warehouse_id);
        if (parseFloat(available) < parseFloat(quantity)) {
          await client.query('ROLLBACK');
          throw { status: 400, message: `Stock insuficiente. Disponible: ${available}` };
        }
        await decrementStock(warehouse_id, quantity);
      }

    } else if (movement_type === 'TRANSFER') {
      if (!warehouse_dest_id) {
        await client.query('ROLLBACK');
        throw { status: 400, message: 'warehouse_dest_id es requerido para transferencias' };
      }

      const available = await getAvailable(warehouse_id);
      if (parseFloat(available) < parseFloat(quantity)) {
        await client.query('ROLLBACK');
        throw { status: 400, message: `Stock insuficiente en el almacén origen. Disponible: ${available}` };
      }

      await decrementStock(warehouse_id, quantity);
      await incrementStock(warehouse_dest_id, quantity);

    } else if (movement_type === 'ADJUSTMENT') {
      const table = isProduct ? 'inventory_stock' : 'material_stock';
      const col   = isProduct ? 'product_id' : 'material_id';
      await client.query(`
        INSERT INTO ${table} (${col}, warehouse_id, quantity_on_hand, last_updated)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (${col}, warehouse_id)
        DO UPDATE SET
          quantity_on_hand = $3,
          last_updated     = NOW()
      `, [itemId, warehouse_id, quantity]);
    }

    await client.query('COMMIT');
    return movement;

  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { getAllMovements, createMovement };