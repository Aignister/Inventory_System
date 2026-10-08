const q = require('../queries/materials.queries');
const service = require('../services/materials.service');
const productsService = require('../services/products.service');
const { getHistory } = require('../services/audit.service');

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') {
    if (err.constraint === 'suppliers_code_key') return res.status(409).json({ error: 'Ya existe un proveedor con ese código' });
    return res.status(409).json({ error: 'Ya existe un material con ese SKU' });
  }
  if (err.code === '22003') {
    return res.status(400).json({
      error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³, peso máximo: 99999.999 kg)',
    });
  }
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const parseStatusBody = (req, res) => {
  const { is_active } = req.body;
  if (typeof is_active !== 'boolean') {
    res.status(400).json({ error: 'is_active (true/false) es requerido' });
    return null;
  }
  return is_active;
};

const getMaterials = async (req, res) => {
  try {
    const { search, supplier_id, status, idle_days, include_inactive } = req.query;
    const materials = await q.getAllMaterials({
      search, supplierId: supplier_id, status, idleDays: parseInt(idle_days) || 0,
      includeInactive: include_inactive === 'true',
    });
    res.json({ materials, total: materials.length });
  } catch (err) {
    handleError(res, err, 'Error al obtener materiales');
  }
};

const getMaterial = async (req, res) => {
  try {
    const material = await q.getMaterialById(req.params.id);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ material });
  } catch (err) {
    handleError(res, err, 'Error al obtener material');
  }
};

const createMaterial = async (req, res) => {
  try {
    const material = await service.createMaterial(req.body, req.user.user_id);
    res.status(201).json({ message: 'Material creado', material });
  } catch (err) {
    handleError(res, err, 'Error al crear material');
  }
};

const updateMaterial = async (req, res) => {
  try {
    const material = await service.updateMaterial(req.params.id, req.body, req.user.user_id);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ message: 'Material actualizado', material });
  } catch (err) {
    handleError(res, err, 'Error al actualizar material');
  }
};

const setMaterialStatus = async (req, res) => {
  try {
    const isActive = parseStatusBody(req, res);
    if (isActive === null) return;
    const material = await service.setMaterialActive(req.params.id, isActive, req.user.user_id);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ message: isActive ? 'Material reactivado' : 'Material desactivado', material });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del material');
  }
};

const getMaterialStock = async (req, res) => {
  try {
    res.json({ stock: await q.getMaterialStockByWarehouse(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener existencias del material');
  }
};

const getMaterialMovements = async (req, res) => {
  try {
    res.json({ movements: await q.getMaterialMovements(req.params.id, { limit: parseInt(req.query.limit) || 50 }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener movimientos del material');
  }
};

const getMaterialUsage = async (req, res) => {
  try {
    res.json({ usage: await q.getMaterialUsage(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener los productos que usan el material');
  }
};

const getMaterialHistory = async (req, res) => {
  try {
    res.json({ history: await getHistory('MATERIAL', req.params.id, { limit: parseInt(req.query.limit) || 100 }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial del material');
  }
};

const getMaterialSuppliers = async (req, res) => {
  try {
    res.json({ suppliers: await q.getMaterialSuppliers(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener los proveedores del material');
  }
};

const linkSupplier = async (req, res) => {
  try {
    const link = await service.linkSupplier(req.params.id, req.params.supplierId, req.body, req.user.user_id);
    res.json({ message: 'Proveedor vinculado', link });
  } catch (err) {
    handleError(res, err, 'Error al vincular el proveedor');
  }
};

const unlinkSupplier = async (req, res) => {
  try {
    const link = await service.unlinkSupplier(req.params.id, req.params.supplierId, req.user.user_id);
    if (!link) return res.status(404).json({ error: 'El material no tiene vinculado a ese proveedor' });
    res.json({ message: 'Proveedor desvinculado' });
  } catch (err) {
    handleError(res, err, 'Error al desvincular el proveedor');
  }
};

const addBOMItem = async (req, res) => {
  try {
    const { product_id, material_id, quantity_required } = req.body;
    if (!product_id || !material_id || !quantity_required) {
      return res.status(400).json({ error: 'product_id, material_id y quantity_required son requeridos' });
    }
    const item = await productsService.addBomItem({ product_id, material_id, quantity_required }, req.user.user_id);
    res.status(201).json({ message: 'Item BOM agregado', item });
  } catch (err) {
    handleError(res, err, 'Error al agregar item al BOM');
  }
};

const removeBOMItem = async (req, res) => {
  try {
    const item = await productsService.removeBomItem(req.params.bom_id, req.user.user_id);
    if (!item) return res.status(404).json({ error: 'Item BOM no encontrado' });
    res.json({ message: 'Item BOM eliminado' });
  } catch (err) {
    handleError(res, err, 'Error al eliminar item del BOM');
  }
};

const getSuppliers = async (req, res) => {
  try {
    res.json({ suppliers: await q.getAllSuppliers({ includeInactive: req.query.include_inactive === 'true' }) });
  } catch (err) {
    handleError(res, err, 'Error al obtener proveedores');
  }
};

const getSupplier = async (req, res) => {
  try {
    const supplier = await q.getSupplierById(req.params.id);
    if (!supplier) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json({ supplier, materials: await q.getSupplierMaterials(req.params.id) });
  } catch (err) {
    handleError(res, err, 'Error al obtener proveedor');
  }
};

const createSupplier = async (req, res) => {
  try {
    const supplier = await service.createSupplier(req.body, req.user.user_id);
    res.status(201).json({ message: 'Proveedor creado', supplier });
  } catch (err) {
    handleError(res, err, 'Error al crear proveedor');
  }
};

const updateSupplier = async (req, res) => {
  try {
    const supplier = await service.updateSupplier(req.params.id, req.body, req.user.user_id);
    if (!supplier) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json({ message: 'Proveedor actualizado', supplier });
  } catch (err) {
    handleError(res, err, 'Error al actualizar proveedor');
  }
};

const setSupplierStatus = async (req, res) => {
  try {
    const isActive = parseStatusBody(req, res);
    if (isActive === null) return;
    const supplier = await service.setSupplierActive(req.params.id, isActive, req.user.user_id);
    if (!supplier) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json({ message: isActive ? 'Proveedor reactivado' : 'Proveedor desactivado', supplier });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del proveedor');
  }
};

module.exports = {
  getMaterials, getMaterial, createMaterial, updateMaterial, setMaterialStatus,
  getMaterialStock, getMaterialMovements, getMaterialUsage, getMaterialHistory,
  getMaterialSuppliers, linkSupplier, unlinkSupplier,
  addBOMItem, removeBOMItem,
  getSuppliers, getSupplier, createSupplier, updateSupplier, setSupplierStatus,
};
