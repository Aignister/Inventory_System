const q = require('../queries/movements.queries');

const VALID_TYPES = ['ENTRY', 'EXIT', 'TRANSFER', 'ADJUSTMENT', 'RETURN'];

const getMovements = async (req, res) => {
  try {
    const { product_id, warehouse_id, movement_type, date_from, date_to, limit } = req.query;
    const movements = await q.getAllMovements({
      product_id, warehouse_id, movement_type,
      date_from, date_to, limit: parseInt(limit) || 100,
    });
    res.json({ movements, total: movements.length });
  } catch (err) {
    console.error('getMovements:', err.message);
    res.status(500).json({ error: 'Error al obtener movimientos' });
  }
};

const createMovement = async (req, res) => {
  try {
    const { product_id, material_id, warehouse_id, movement_type, quantity } = req.body;

    if (!warehouse_id || !movement_type || !quantity) {
      return res.status(400).json({
        error: 'warehouse_id, movement_type y quantity son requeridos',
      });
    }
    if (!product_id && !material_id) {
      return res.status(400).json({
        error: 'Debe especificar product_id o material_id',
      });
    }
    if (product_id && material_id) {
      return res.status(400).json({
        error: 'Especifica solo product_id o material_id, no ambos',
      });
    }
    if (!VALID_TYPES.includes(movement_type)) {
      return res.status(400).json({
        error: `Tipo invalido. Validos: ${VALID_TYPES.join(', ')}`,
      });
    }
    if (parseFloat(quantity) <= 0) {
      return res.status(400).json({ error: 'La cantidad debe ser mayor a 0' });
    }

    const movement = await q.createMovement(req.body, req.user.user_id);
    res.status(201).json({ message: 'Movimiento registrado', movement });

  } catch (err) {
    if (err.code === '23514') {
      return res.status(400).json({ error: 'La operación dejaría el stock en negativo, no permitido' });
    }
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('createMovement:', err.message);
    res.status(500).json({ error: 'Error al registrar movimiento' });
  }
};

const getMovementTypes = (req, res) => {
  res.json({ types: VALID_TYPES });
};

module.exports = { getMovements, createMovement, getMovementTypes };