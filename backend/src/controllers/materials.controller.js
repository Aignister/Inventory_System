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

    const missing = [];
    if (!sku) missing.push('SKU');
    if (!name) missing.push('nombre');
    if (missing.length > 0) {
      return res.status(400).json({
        error: `Campos requeridos faltantes: ${missing.join(', ')}`,
      });
    }

    const material = await q.createMaterial(req.body);
    res.status(201).json({ message: 'Material creado', material });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un material con ese SKU' });
    }
    if (err.code === '22003') {
      return res.status(400).json({
        error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³, peso máximo: 99999.999 kg)',
      });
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
    if (err.code === '22003') {
      return res.status(400).json({
        error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³, peso máximo: 99999.999 kg)',
      });
    }
    if (err.code === '23505' && err.constraint === 'uq_material_suppliers_preferred') {
      return res.status(409).json({
      error: 'Este material ya tiene un proveedor preferido. Quita la preferencia del actual antes de asignar uno nuevo.',
      });
    }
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
    const missing = [];
    if (!code) missing.push('código');
    if (!name) missing.push('nombre');
    if (missing.length > 0) {
      return res.status(400).json({ error: `Campos requeridos faltantes: ${missing.join(', ')}` });
    }
    const supplier = await q.createSupplier(req.body);
    res.status(201).json({ message: 'Proveedor creado', supplier });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un proveedor con ese código' });
    }
    console.error('createSupplier:', err.message);
    res.status(500).json({ error: 'Error al crear proveedor' });
  }
};

const updateSupplier = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: 'El nombre es requerido' });

    const supplier = await q.updateSupplier(req.params.id, req.body);
    if (!supplier) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json({ message: 'Proveedor actualizado', supplier });
  } catch (err) {
    console.error('updateSupplier:', err.message);
    res.status(500).json({ error: 'Error al actualizar proveedor' });
  }
};

const deleteSupplier = async (req, res) => {
  try {
    const supplier = await q.deleteSupplier(req.params.id);
    if (!supplier) return res.status(404).json({ error: 'Proveedor no encontrado' });
    res.json({ message: `Proveedor "${supplier.name}" desactivado` });
  } catch (err) {
    console.error('deleteSupplier:', err.message);
    res.status(500).json({ error: 'Error al desactivar proveedor' });
  }
};

module.exports = {
  getMaterials, getMaterial, createMaterial, updateMaterial, deleteMaterial,
  addBOMItem, removeBOMItem,
  getSuppliers, createSupplier, updateSupplier, deleteSupplier,
};