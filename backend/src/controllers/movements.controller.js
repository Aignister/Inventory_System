const q       = require('../queries/movements.queries');
const service = require('../services/movements.service');
const { MOVEMENT_TYPES, REASON_CODES } = require('../constants/movements');

const REFERENCE_TYPES = ['MANUAL', 'SALE', 'PRODUCTION', 'PURCHASE', 'TRANSFER'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const handleError = (res, err, fallback) => {
  if (err.code === '23514') {
    return res.status(400).json({ error: 'La operación viola una regla de integridad (ej. dejaría el stock en negativo)' });
  }
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const parseFilters = (query) => {
  const f = {};
  for (const key of ['product_id', 'material_id', 'warehouse_id']) {
    if (query[key]) {
      if (!UUID_RE.test(query[key])) throw { status: 400, message: `${key} no es un identificador válido` };
      f[key] = query[key];
    }
  }
  if (query.movement_type) {
    if (!MOVEMENT_TYPES.includes(query.movement_type)) throw { status: 400, message: 'Tipo de movimiento inválido' };
    f.movement_type = query.movement_type;
  }
  if (query.reason_code) {
    if (!REASON_CODES.includes(query.reason_code)) throw { status: 400, message: 'Motivo inválido' };
    f.reason_code = query.reason_code;
  }
  if (query.reference_type) {
    if (!REFERENCE_TYPES.includes(query.reference_type)) throw { status: 400, message: 'Origen inválido' };
    f.reference_type = query.reference_type;
  }
  if (query.item_kind) {
    if (!['product', 'material'].includes(query.item_kind)) throw { status: 400, message: 'item_kind debe ser product o material' };
    f.item_kind = query.item_kind;
  }
  for (const key of ['date_from', 'date_to']) {
    if (query[key]) {
      if (!DATE_RE.test(query[key])) throw { status: 400, message: `${key} debe tener formato AAAA-MM-DD` };
      f[key] = query[key];
    }
  }
  if (query.search && query.search.trim()) f.search = query.search.trim();
  return f;
};

const getMovements = async (req, res) => {
  try {
    const filters = parseFilters(req.query);
    const pageSize = Math.min(Math.max(parseInt(req.query.page_size) || 50, 1), 200);
    const page = Math.max(parseInt(req.query.page) || 1, 1);

    const result = await q.getAllMovements(filters, { limit: pageSize, offset: (page - 1) * pageSize });
    res.json({ ...result, page, page_size: pageSize });
  } catch (err) {
    handleError(res, err, 'Error al obtener movimientos');
  }
};

const getMovement = async (req, res) => {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Identificador inválido' });
    const result = await q.getMovementById(req.params.id);
    if (!result) return res.status(404).json({ error: 'Movimiento no encontrado' });
    res.json(result);
  } catch (err) {
    handleError(res, err, 'Error al obtener el movimiento');
  }
};

const TYPE_LABELS = {
  RECEIPT: 'Entrada', ISSUE: 'Salida', TRANSFER: 'Transferencia', ADJUSTMENT_IN: 'Ajuste (+)',
  ADJUSTMENT_OUT: 'Ajuste (-)', RETURN_CUSTOMER: 'Devolución de cliente', RETURN_SUPPLIER: 'Devolución a proveedor',
};
const REASON_LABELS = {
  COUNT_CORRECTION: 'Corrección por conteo', DAMAGED: 'Dañado', EXPIRED: 'Caducado', LOST: 'Pérdida / faltante',
  SCRAP: 'Merma', FOUND: 'Sobrante encontrado', INTERNAL_USE: 'Uso interno', SAMPLE: 'Muestra', CUSTOMER_REQUEST: 'Solicitud del cliente', OTHER: 'Otro',
};
const REFERENCE_LABELS = { MANUAL: 'Manual', SALE: 'Venta', PRODUCTION: 'Producción', PURCHASE: 'Compra', TRANSFER: 'Transferencia' };

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s) && Number.isNaN(Number(s))) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const exportMovements = async (req, res) => {
  try {
    const rows = await q.getMovementsForExport(parseFilters(req.query));
    const header = [
      'Fecha', 'Tipo', 'Tipo de ítem', 'SKU', 'Ítem', 'Unidad', 'Almacén', 'Almacén destino', 'Cantidad',
      'Saldo después', 'Saldo destino', 'Costo unitario', 'Valor', 'Motivo', 'Origen', 'Referencia', 'Folio', 'Usuario', 'Notas',
    ];
    const lines = rows.map((r) => [
      r.moved_at, TYPE_LABELS[r.movement_type] || r.movement_type, r.product_id ? 'Producto' : 'Material',
      r.product_sku || r.material_sku, r.product_name || r.material_name, r.unit_of_measure,
      r.warehouse, r.warehouse_dest, Number(r.quantity), r.balance_after, r.balance_after_dest,
      r.unit_cost_at_time, Number(r.value).toFixed(2), r.reason_code ? REASON_LABELS[r.reason_code] : '',
      REFERENCE_LABELS[r.reference_type] || r.reference_type, r.reference_label, r.document_number, r.moved_by, r.notes,
    ].map(csvCell).join(','));

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="movimientos-${stamp}.csv"`);
    res.send('﻿' + [header.join(','), ...lines].join('\r\n'));
  } catch (err) {
    handleError(res, err, 'Error al exportar movimientos');
  }
};

const createMovement = async (req, res) => {
  try {
    const { product_id, material_id, warehouse_id, movement_type, quantity } = req.body;

    if (!warehouse_id || !movement_type || !quantity) {
      return res.status(400).json({ error: 'warehouse_id, movement_type y quantity son requeridos' });
    }
    if (!product_id && !material_id) {
      return res.status(400).json({ error: 'Debe especificar product_id o material_id' });
    }
    if (product_id && material_id) {
      return res.status(400).json({ error: 'Especifica solo product_id o material_id, no ambos' });
    }

    const movement = await service.createMovement(req.body, req.user.user_id);
    res.status(201).json({ message: 'Movimiento registrado', movement });
  } catch (err) {
    handleError(res, err, 'Error al registrar movimiento');
  }
};

const createProduction = async (req, res) => {
  try {
    const { product_id, warehouse_id, quantity } = req.body;
    if (!product_id || !warehouse_id || !quantity) {
      return res.status(400).json({ error: 'product_id, warehouse_id y quantity son requeridos' });
    }

    const result = await service.createProduction(req.body, req.user.user_id);
    res.status(201).json({ message: 'Producción registrada', ...result });
  } catch (err) {
    handleError(res, err, 'Error al registrar producción');
  }
};

const createTransfer = async (req, res) => {
  try {
    const result = await service.createTransfer(req.body, req.user.user_id);
    res.status(201).json({ message: 'Transferencia registrada', ...result });
  } catch (err) {
    handleError(res, err, 'Error al registrar transferencia');
  }
};

const getMovementTypes = (req, res) => {
  res.json({ types: MOVEMENT_TYPES, reasons: REASON_CODES, references: REFERENCE_TYPES });
};

module.exports = {
  getMovements, getMovement, exportMovements,
  createMovement, createProduction, createTransfer, getMovementTypes,
};
