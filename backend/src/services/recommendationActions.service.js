const AppError = require('../utils/AppError');
const { withTransaction } = require('../utils/transaction');
const { createOrderTx } = require('./purchasing.service');
const { createProductionTx } = require('./movements.service');
const { logChange } = require('./audit.service');

const fmt = (n) => Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 });

const purchase = async (client, rec, userId) => {
  const a = rec.action;
  if (!a.supplier_id) throw new AppError(400, 'La recomendación no tiene proveedor; vincula uno al material y vuelve a generar');
  const order = await createOrderTx(client, {
    supplier_id: a.supplier_id,
    origin: 'AI_RECOMMENDATION',
    notes: `Creada al aceptar la recomendación: ${rec.title}`,
    lines: [{ material_id: rec.material_id, quantity_ordered: a.quantity, unit_cost: a.unit_cost ?? undefined }],
  }, userId);
  return {
    outcome: { type: 'PURCHASE_ORDER', order_id: order.order_id, order_number: order.order_number, total_amount: Number(order.total_amount) },
    notes: `Orden de compra ${order.order_number} creada en borrador`,
  };
};

const reorderPoint = async (client, rec, userId) => {
  const isProduct = !!rec.product_id;
  const table = isProduct ? 'products' : 'raw_materials';
  const col = isProduct ? 'product_id' : 'material_id';
  const cur = await client.query(`SELECT sku, name, reorder_point FROM ${table} WHERE ${col} = $1::uuid FOR UPDATE`, [rec[col]]);
  const item = cur.rows[0];
  if (!item) throw new AppError(404, `${isProduct ? 'Producto' : 'Material'} no encontrado`);

  const oldValue = Number(item.reorder_point);
  const newValue = Number(rec.action.new_reorder_point);
  if (!(newValue >= 0)) throw new AppError(400, 'El punto de reorden recomendado no es válido');
  if (oldValue !== newValue) {
    await client.query(`UPDATE ${table} SET reorder_point = $1, updated_at = NOW() WHERE ${col} = $2::uuid`, [newValue, rec[col]]);
    await logChange(client, {
      entityType: isProduct ? 'PRODUCT' : 'MATERIAL', entityId: rec[col], entityLabel: `${item.sku} — ${item.name}`,
      action: 'UPDATE', changes: { reorder_point: { old: oldValue, new: newValue } }, userId,
    });
  }
  return {
    outcome: { type: 'REORDER_POINT', old: oldValue, new: newValue },
    notes: `Punto de reorden ${fmt(oldValue)} → ${fmt(newValue)}`,
  };
};

const production = async (client, rec, userId, body) => {
  const p = body.production;
  if (!p) {
    return {
      outcome: { type: 'PRODUCTION', registered: false, quantity: Number(rec.action.quantity) },
      notes: 'Aceptada; la producción se registrará cuando se realice',
    };
  }
  const result = await createProductionTx(client, {
    product_id: rec.product_id, warehouse_id: p.warehouse_id, materials_warehouse_id: p.materials_warehouse_id,
    quantity: p.quantity, notes: p.notes || `Producción por recomendación: ${rec.title}`,
  }, userId);
  return {
    outcome: { type: 'PRODUCTION', registered: true, quantity: Number(p.quantity), movement_id: result.movement.movement_id },
    notes: `Producción de ${fmt(p.quantity)} ${rec.action.unit || 'unidad(es)'} registrada`,
  };
};

const noted = async (client, rec) => ({
  outcome: { type: 'NOTED' },
  notes: `Decisión registrada: pausar la ${rec.action.pause === 'PRODUCTION' ? 'producción' : 'compra'}`,
});

const ACTIONS = { PURCHASE: purchase, ADJUST_REORDER_POINT: reorderPoint, PRODUCTION: production, REDUCE_STOCK: noted };

const acceptRecommendation = async (recId, body, userId) => withTransaction(async (client) => {
  const cur = await client.query(`SELECT * FROM ai_recommendations WHERE rec_id = $1::uuid FOR UPDATE`, [recId]);
  const rec = cur.rows[0];
  if (!rec) throw new AppError(404, 'Recomendación no encontrada');
  if (rec.status !== 'PENDING') throw new AppError(409, 'La recomendación ya fue atendida o fue reemplazada');
  if (rec.expires_at && new Date(rec.expires_at) < new Date()) throw new AppError(409, 'La recomendación caducó; genera recomendaciones nuevas');

  const run = ACTIONS[rec.rec_type];
  if (!run) throw new AppError(400, `Tipo de recomendación no soportado: ${rec.rec_type}`);
  const { outcome, notes } = await run(client, rec, userId, body);

  const r = await client.query(`
    UPDATE ai_recommendations
    SET status = 'ACCEPTED', outcome = $2::jsonb, resolution_notes = $3, resolved_by = $4, resolved_at = NOW()
    WHERE rec_id = $1::uuid
    RETURNING *
  `, [recId, JSON.stringify(outcome), body.resolution_notes ? `${notes}. ${body.resolution_notes}` : notes, userId]);
  return r.rows[0];
});

module.exports = { acceptRecommendation };
