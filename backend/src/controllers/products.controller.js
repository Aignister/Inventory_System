const q       = require('../queries/products.queries');
const service = require('../services/products.service');
const { getHistory } = require('../services/audit.service');

const handleError = (res, err, fallback) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') {
    if (err.constraint === 'products_barcode_key') return res.status(409).json({ error: 'Ya existe un producto con ese código de barras' });
    if (err.constraint === 'uq_product_categories_name') return res.status(409).json({ error: 'Ya existe una categoría con ese nombre' });
    return res.status(409).json({ error: 'Ya existe un producto con ese SKU' });
  }
  if (err.code === '22003') {
    return res.status(400).json({ error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³)' });
  }
  console.error(`${fallback}:`, err.message);
  return res.status(500).json({ error: fallback });
};

const getCategories = async (req, res) => {
  try {
    const categories = await q.getAllCategories({ includeInactive: req.query.include_inactive === 'true' });
    res.json({ categories });
  } catch (err) {
    handleError(res, err, 'Error al obtener categorías');
  }
};

const createCategory = async (req, res) => {
  try {
    const category = await service.createCategory(req.body, req.user.user_id);
    res.status(201).json({ message: 'Categoría creada', category });
  } catch (err) {
    handleError(res, err, 'Error al crear categoría');
  }
};

const updateCategory = async (req, res) => {
  try {
    const category = await service.updateCategory(req.params.id, req.body, req.user.user_id);
    if (!category) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json({ message: 'Categoría actualizada', category });
  } catch (err) {
    handleError(res, err, 'Error al actualizar categoría');
  }
};

const setCategoryStatus = async (req, res) => {
  try {
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    const category = await service.setCategoryActive(req.params.id, is_active, req.user.user_id);
    if (!category) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json({ message: is_active ? 'Categoría reactivada' : 'Categoría desactivada', category });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado de la categoría');
  }
};

const deleteCategory = async (req, res) => {
  try {
    const category = await service.deleteCategory(req.params.id, req.user.user_id);
    if (!category) return res.status(404).json({ error: 'Categoría no encontrada' });
    res.json({ message: `Categoría "${category.name}" eliminada correctamente` });
  } catch (err) {
    handleError(res, err, 'Error al eliminar categoría');
  }
};

const getProducts = async (req, res) => {
  try {
    const { search, category_id, status, idle_days, include_inactive } = req.query;
    const products = await q.getAllProducts({
      search, category_id, status, idleDays: parseInt(idle_days) || 0,
      includeInactive: include_inactive === 'true',
    });
    res.json({ products, total: products.length });
  } catch (err) {
    handleError(res, err, 'Error al obtener productos');
  }
};

const getProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await q.getProductById(id);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });

    const bom = await q.getProductBOM(id);
    res.json({ product: { ...product, bom } });
  } catch (err) {
    handleError(res, err, 'Error al obtener producto');
  }
};

const createProduct = async (req, res) => {
  try {
    const product = await service.createProduct(req.body, req.user.user_id);
    res.status(201).json({ message: 'Producto creado', product });
  } catch (err) {
    handleError(res, err, 'Error al crear producto');
  }
};

const updateProduct = async (req, res) => {
  try {
    const product = await service.updateProduct(req.params.id, req.body, req.user.user_id);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json({ message: 'Producto actualizado', product });
  } catch (err) {
    handleError(res, err, 'Error al actualizar producto');
  }
};

const setProductStatus = async (req, res) => {
  try {
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') return res.status(400).json({ error: 'is_active (true/false) es requerido' });
    const product = await service.setProductActive(req.params.id, is_active, req.user.user_id);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json({ message: is_active ? 'Producto reactivado' : 'Producto desactivado', product });
  } catch (err) {
    handleError(res, err, 'Error al cambiar el estado del producto');
  }
};

const getProductStock = async (req, res) => {
  try {
    const stock = await q.getProductStockByWarehouse(req.params.id);
    res.json({ stock });
  } catch (err) {
    handleError(res, err, 'Error al obtener existencias del producto');
  }
};

const getProductMovements = async (req, res) => {
  try {
    const movements = await q.getProductMovements(req.params.id, { limit: parseInt(req.query.limit) || 50 });
    res.json({ movements });
  } catch (err) {
    handleError(res, err, 'Error al obtener movimientos');
  }
};

const getProductHistory = async (req, res) => {
  try {
    const history = await getHistory('PRODUCT', req.params.id, { limit: parseInt(req.query.limit) || 100 });
    res.json({ history });
  } catch (err) {
    handleError(res, err, 'Error al obtener el historial del producto');
  }
};

module.exports = {
  getCategories, createCategory, updateCategory, setCategoryStatus, deleteCategory,
  getProducts, getProduct, createProduct, updateProduct, setProductStatus,
  getProductStock, getProductMovements, getProductHistory,
};
