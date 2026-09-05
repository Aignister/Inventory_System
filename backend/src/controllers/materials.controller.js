const q = require('../queries/materials.queries');

const getMaterials = async (req, res) => {
  try {
    const { search } = req.query;
    const materials = await q.getAllMaterials({ search });
    res.json({ materials, total: materials.length });
  } catch (err) {
    console.error('getMaterials:', err.message);
    res.status(500).json({ error: 'Error al obtener materiales' });
  }
};

const getMaterial = async (req, res) => {
  try {
    const material = await q.getMaterialById(req.params.id);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ material });
  } catch (err) {
    console.error('getMaterial:', err.message);
    res.status(500).json({ error: 'Error al obtener material' });
  }
};

const createMaterial = async (req, res) => {
  try {
    const { sku, name } = req.body;
    if (!sku || !name) {
      return res.status(400).json({ error: 'SKU y nombre son requeridos' });
    }
    const material = await q.createMaterial(req.body);
    res.status(201).json({ message: 'Material creado', material });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un material con ese SKU' });
    }
    console.error('createMaterial:', err.message);
    res.status(500).json({ error: 'Error al crear material' });
  }
};

const updateMaterial = async (req, res) => {
  try {
    const material = await q.updateMaterial(req.params.id, req.body);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ message: 'Material actualizado', material });
  } catch (err) {
    console.error('updateMaterial:', err.message);
    res.status(500).json({ error: 'Error al actualizar material' });
  }
};

const deleteMaterial = async (req, res) => {
  try {
    const material = await q.deleteMaterial(req.params.id);
    if (!material) return res.status(404).json({ error: 'Material no encontrado' });
    res.json({ message: `Material "${material.name}" desactivado` });
  } catch (err) {
    console.error('deleteMaterial:', err.message);
    res.status(500).json({ error: 'Error al desactivar material' });
  }
};

const addBOMItem = async (req, res) => {
  try {
    const { product_id, material_id, quantity_required, unit_of_measure } = req.body;
    if (!product_id || !material_id || !quantity_required) {
      return res.status(400).json({ error: 'product_id, material_id y quantity_required son requeridos' });
    }
    const item = await q.addBOMItem({ product_id, material_id, quantity_required, unit_of_measure });
    res.status(201).json({ message: 'Item BOM agregado', item });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(400).json({ error: 'El producto o material especificado no existe' });
    }
    console.error('addBOMItem:', err.message);
    res.status(500).json({ error: 'Error al agregar item al BOM' });
  }
};

const removeBOMItem = async (req, res) => {
  try {
    const item = await q.removeBOMItem(req.params.bom_id);
    if (!item) return res.status(404).json({ error: 'Item BOM no encontrado' });
    res.json({ message: 'Item BOM eliminado' });
  } catch (err) {
    console.error('removeBOMItem:', err.message);
    res.status(500).json({ error: 'Error al eliminar item del BOM' });
  }
};

const getSuppliers = async (req, res) => {
  try {
    const suppliers = await q.getAllSuppliers();
    res.json({ suppliers });
  } catch (err) {
    console.error('getSuppliers:', err.message);
    res.status(500).json({ error: 'Error al obtener proveedores' });
  }
};

const createSupplier = async (req, res) => {
  try {
    const { code, name } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Codigo y nombre del proveedor son requeridos' });
    }
    const supplier = await q.createSupplier(req.body);
    res.status(201).json({ message: 'Proveedor creado', supplier });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un proveedor con ese codigo' });
    }
    console.error('createSupplier:', err.message);
    res.status(500).json({ error: 'Error al crear proveedor' });
  }
};

module.exports = {
  getMaterials, getMaterial, createMaterial, updateMaterial, deleteMaterial,
  addBOMItem, removeBOMItem,
  getSuppliers, createSupplier,
};