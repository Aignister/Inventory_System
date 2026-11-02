const pool = require('../config/db');

const takeSnapshot = async () => {
  const day = (await pool.query(`SELECT CURRENT_DATE AS d`)).rows[0].d;

  await pool.query(`
    INSERT INTO stock_snapshots (snapshot_date, warehouse_id, product_id, quantity_on_hand, quantity_reserved)
    SELECT CURRENT_DATE, s.warehouse_id, s.product_id, s.quantity_on_hand, s.quantity_reserved
    FROM inventory_stock s
    ON CONFLICT (snapshot_date, warehouse_id, product_id) WHERE product_id IS NOT NULL
    DO UPDATE SET quantity_on_hand = EXCLUDED.quantity_on_hand, quantity_reserved = EXCLUDED.quantity_reserved
  `);
  await pool.query(`
    INSERT INTO stock_snapshots (snapshot_date, warehouse_id, material_id, quantity_on_hand, quantity_reserved)
    SELECT CURRENT_DATE, s.warehouse_id, s.material_id, s.quantity_on_hand, s.quantity_reserved
    FROM material_stock s
    ON CONFLICT (snapshot_date, warehouse_id, material_id) WHERE material_id IS NOT NULL
    DO UPDATE SET quantity_on_hand = EXCLUDED.quantity_on_hand, quantity_reserved = EXCLUDED.quantity_reserved
  `);
  return day;
};

const HALF_HOUR = 30 * 60 * 1000;

const startSnapshotService = () => {
  const run = () => takeSnapshot().catch((e) => console.error('Error en snapshots de inventario:', e.message));
  run();
  const timer = setInterval(run, HALF_HOUR);
  if (timer.unref) timer.unref();
  console.log('Servicio de snapshots de inventario iniciado (cada 30 minutos)');
};

module.exports = { takeSnapshot, startSnapshotService };
