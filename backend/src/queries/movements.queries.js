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
      w.name         AS warehouse,
      w.code         AS warehouse_code,
      wd.name        AS warehouse_dest,
      u.first_name || ' ' || u.last_name AS moved_by
    FROM inventory_movements m
    LEFT JOIN products      p  ON p.product_id    = m.product_id
    LEFT JOIN raw_materials r  ON r.material_id   = m.material_id
    JOIN      warehouses    w  ON w.warehouse_id  = m.warehouse_id
    LEFT JOIN warehouses    wd ON wd.warehouse_id = m.warehouse_dest_id
    LEFT JOIN users         u  ON u.user_id       = m.moved_by
    ${where}
    ORDER BY m.moved_at DESC
    LIMIT $${i}
  `, params);
  return result.rows;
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

    const movResult = await client.query(`
      INSERT INTO inventory_movements (
        movement_id, product_id, material_id, warehouse_id, warehouse_dest_id,
        movement_type, quantity, unit_cost_at_time,
        reference_type, reference_id, moved_at, moved_by, notes
      ) VALUES (
        gen_random_uuid(), $1, $2, $3, $4,
        $5, $6, $7, $8, $9, NOW(), $10, $11
      )
      RETURNING *
    `, [
      product_id || null, material_id || null, warehouse_id, warehouse_dest_id || null,
      movement_type, quantity, unit_cost_at_time || null,
      reference_type || 'MANUAL', reference_id || null, user_id, notes || null,
    ]);

    const movement = movResult.rows[0];
    const isProduct  = !!product_id;
    const stockTable = isProduct ? 'inventory_stock' : 'material_stock';
    const itemCol    = isProduct ? 'product_id'      : 'material_id';
    const itemId     = isProduct ? product_id        : material_id;

    if (movement_type === 'ENTRY') {
      await client.query(`
        INSERT INTO ${stockTable} (${itemCol}, warehouse_id, quantity_on_hand, last_entry_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (${itemCol}, warehouse_id)
        DO UPDATE SET
          quantity_on_hand = ${stockTable}.quantity_on_hand + $3,
          last_entry_at    = NOW(),
          last_updated     = NOW()
      `, [itemId, warehouse_id, quantity]);

    } else if (movement_type === 'EXIT' || movement_type === 'RETURN') {
      const stockCheck = await client.query(`
        SELECT quantity_available
        FROM ${stockTable}
        WHERE ${itemCol} = $1 AND warehouse_id = $2
      `, [itemId, warehouse_id]);

      const available = stockCheck.rows[0]?.quantity_available || 0;
      if (parseFloat(available) < parseFloat(quantity)) {
        await client.query('ROLLBACK');
        throw { status: 400, message: `Stock insuficiente. Disponible: ${available}` };
      }

      await client.query(`
        UPDATE ${stockTable}
        SET
          quantity_on_hand = quantity_on_hand - $1,
          last_exit_at     = NOW(),
          last_updated     = NOW()
        WHERE ${itemCol} = $2 AND warehouse_id = $3
      `, [quantity, itemId, warehouse_id]);

    } else if (movement_type === 'TRANSFER') {
      if (!warehouse_dest_id) {
        await client.query('ROLLBACK');
        throw { status: 400, message: 'warehouse_dest_id es requerido para transferencias' };
      }

      await client.query(`
        UPDATE ${stockTable}
        SET
          quantity_on_hand = quantity_on_hand - $1,
          last_exit_at     = NOW(),
          last_updated     = NOW()
        WHERE ${itemCol} = $2 AND warehouse_id = $3
      `, [quantity, itemId, warehouse_id]);

      await client.query(`
        INSERT INTO ${stockTable} (${itemCol}, warehouse_id, quantity_on_hand, last_entry_at)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (${itemCol}, warehouse_id)
        DO UPDATE SET
          quantity_on_hand = ${stockTable}.quantity_on_hand + $3,
          last_entry_at    = NOW(),
          last_updated     = NOW()
      `, [itemId, warehouse_dest_id, quantity]);

    } else if (movement_type === 'ADJUSTMENT') {
      await client.query(`
        INSERT INTO ${stockTable} (${itemCol}, warehouse_id, quantity_on_hand, last_updated)
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (${itemCol}, warehouse_id)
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