import { useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Trash2, Tags } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Input, Select } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import { IconButton } from '../components/ui/IconButton';
import { getCategories, getProducts, getProduct, deleteProduct } from '../api/products';
import { hasRole } from '../lib/session';
import { CategoriesModal } from '../components/modals/CategoriesModal';
import { ProductFormModal } from '../components/modals/ProductFormModal';
import { ProductDetailModal } from '../components/modals/ProductDetailModal';

const STATUS_OPTIONS = [
  { value: '',             label: 'Todos los estados' },
  { value: 'OK',           label: 'OK' },
  { value: 'LOW_STOCK',    label: 'Stock bajo' },
  { value: 'OUT_OF_STOCK', label: 'Sin stock' },
];

export default function Products() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [showCategories, setShowCategories] = useState(false);
  const [formState, setFormState] = useState(null);
  const [detailId, setDetailId] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const loadCategories = async () => {
    try {
      const data = await getCategories();
      setCategories(data.categories);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getProducts({
        search: search || undefined,
        category_id: categoryFilter || undefined,
        status: statusFilter || undefined,
      });
      setProducts(data.products);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadCategories(); }, []);

  useEffect(() => {
    const t = setTimeout(loadProducts, 350);
    return () => clearTimeout(t);
  }, [search, categoryFilter, statusFilter]);

  const openEditProduct = async (productId) => {
    setError('');
    try {
      const data = await getProduct(productId);
      setFormState({ mode: 'edit', product: data.product });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (product) => {
    if (!window.confirm(`¿Desactivar "${product.name}"? Podrás seguir consultando su historial.`)) return;
    try {
      await deleteProduct(product.product_id);
      loadProducts();
    } catch (err) {
      setError(err.message);
    }
  };

  const categoryOptions = [
    { value: '', label: 'Todas las categorías' },
    ...categories.map((c) => ({ value: c.category_id, label: c.name })),
  ];

  const columns = [
    { key: 'sku', label: 'SKU', className: 'font-mono' },
    { key: 'name', label: 'Nombre' },
    { key: 'category', label: 'Categoría' },
    { key: 'total_stock', label: 'Stock', render: (value) => Number(value || 0) },
    { key: 'stock_status', label: 'Estado', render: (value) => <Badge status={value || 'OK'} /> },
    {
      key: 'actions', label: '', className: 'w-28',
      render: (_, row) => (
        <div className="flex items-center gap-1">
          <IconButton onClick={() => setDetailId(row.product_id)} label="Ver detalle">
            <Eye className="h-4 w-4" />
          </IconButton>
          {canManage && (
            <IconButton onClick={() => openEditProduct(row.product_id)} label="Editar">
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {canDelete && (
            <IconButton onClick={() => handleDelete(row)} label="Desactivar" danger>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Productos</h1>
          <p className="mt-1 text-sm text-text-secondary">Catálogo de productos terminados</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowCategories(true)}>
            <Tags className="h-4 w-4" />
            Categorías
          </Button>
          {canManage && (
            <Button onClick={() => setFormState({ mode: 'create' })}>
              <Plus className="h-4 w-4" />
              Nuevo producto
            </Button>
          )}
        </div>
      </div>

      <Card className="mt-6">
        <CardBody>
          <div className="flex flex-wrap gap-3">
            <div className="min-w-55 flex-1">
              <Input
                placeholder="Buscar por nombre o SKU…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
            <div className="w-56">
              <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} options={categoryOptions} />
            </div>
            <div className="w-52">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
            </div>
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={products}
          loading={loading}
          keyField="product_id"
          emptyMsg="No se encontraron productos"
        />
      </div>

      <CategoriesModal
        isOpen={showCategories}
        onClose={() => setShowCategories(false)}
        categories={categories}
        onChanged={loadCategories}
      />

      <ProductFormModal
        state={formState}
        categories={categories}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); loadProducts(); }}
      />

      <ProductDetailModal productId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}