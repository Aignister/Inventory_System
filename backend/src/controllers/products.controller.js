const q = require('../queries/products.queries');

const getCategories = async (req, res) => {
  try {
    const categories = await q.getAllCategories();
    res.json({ categories });
  } catch (err) {
    console.error('getCategories:', err.message);
    res.status(500).json({ error: 'Error al obtener categorias' });
  }
};

const createCategory = async (req, res) => {
  try {
    const { name, description, parent_id } = req.body;
    if (!name) return res.status(400).json({ error: 'El nombre es requerido' });

    const category = await q.createCategory({ name, description, parent_id });
    res.status(201).json({ message: 'Categoria creada', category });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe una categoria con ese nombre' });
    }
    console.error('createCategory:', err.message);
    res.status(500).json({ error: 'Error al crear categoria' });
  }
};

const updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, parent_id } = req.body;
    if (!name) return res.status(400).json({ error: 'El nombre es requerido' });

    const category = await q.updateCategory(id, { name, description, parent_id });
    if (!category) return res.status(404).json({ error: 'Categoria no encontrada' });

    res.json({ message: 'Categoria actualizada', category });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe una categoria con ese nombre' });
    }
    console.error('updateCategory:', err.message);
    res.status(500).json({ error: 'Error al actualizar categoria' });
  }
};

const deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const category = await q.deleteCategory(id);
    if (!category) return res.status(404).json({ error: 'Categoria no encontrada' });
    res.json({ message: `Categoria "${category.name}" eliminada correctamente` });
  } catch (err) {
    if (err.code === '23503') {
      return res.status(409).json({
        error: 'No se puede eliminar: hay productos asignados a esta categoria. Reasígnalos primero.',
      });
    }
    console.error('deleteCategory:', err.message);
    res.status(500).json({ error: 'Error al eliminar categoria' });
  }
};

const getProducts = async (req, res) => {
  try {
    const { search, category_id, status } = req.query;
    const products = await q.getAllProducts({ search, category_id, status });
    res.json({ products, total: products.length });
  } catch (err) {
    console.error('getProducts:', err.message);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
};

const getProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await q.getProductById(id);

    if (!product) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    const bom = await q.getProductBOM(id);
    res.json({ product: { ...product, bom } });
  } catch (err) {
    console.error('getProduct:', err.message);
    res.status(500).json({ error: 'Error al obtener producto' });
  }
};

const createProduct = async (req, res) => {
  try {
    const { sku, name, category_id } = req.body;

    const missing = [];
    if (!sku) missing.push('SKU');
    if (!name) missing.push('nombre');
    if (!category_id) missing.push('categoría');
    if (missing.length > 0) {
      return res.status(400).json({
        error: `Campos requeridos faltantes: ${missing.join(', ')}`,
      });
    }

    const product = await q.createProduct(req.body);
    res.status(201).json({ message: 'Producto creado', product });
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint === 'products_barcode_key') {
        return res.status(409).json({ error: 'Ya existe un producto con ese código de barras' });
      }
      return res.status(409).json({ error: 'Ya existe un producto con ese SKU' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'La categoria especificada no existe' });
    }
    if (err.code === '22003') {
      return res.status(400).json({
        error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³)',
      });
    }
    console.error('createProduct:', err.message);
    res.status(500).json({ error: 'Error al crear producto' });
  }
};

const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await q.updateProduct(id, req.body);

    if (!product) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json({ message: 'Producto actualizado', product });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un producto con ese código de barras' });
    }
    if (err.code === '23503') {
      return res.status(400).json({ error: 'La categoria especificada no existe' });
    }
    if (err.code === '22003') {
      return res.status(400).json({
        error: 'Uno de los valores numéricos excede el máximo permitido (ej. volumen máximo: 99.999999 m³)',
      });
    }
    console.error('updateProduct:', err.message);
    res.status(500).json({ error: 'Error al actualizar producto' });
  }
};

const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await q.deleteProduct(id);

    if (!product) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }
    res.json({ message: `Producto "${product.name}" desactivado correctamente` });
  } catch (err) {
    console.error('deleteProduct:', err.message);
    res.status(500).json({ error: 'Error al desactivar producto' });
  }
};

const getProductMovements = async (req, res) => {
  try {
    const { id } = req.params;
    const { limit } = req.query;
    const movements = await q.getProductMovements(id, { limit: parseInt(limit) || 50 });
    res.json({ movements });
  } catch (err) {
    console.error('getProductMovements:', err.message);
    res.status(500).json({ error: 'Error al obtener movimientos' });
  }
};

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductMovements,
};