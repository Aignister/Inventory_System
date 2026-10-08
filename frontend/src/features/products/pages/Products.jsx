import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Eye, Pencil, Power, Tags } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Pagination } from '../../../components/ui/Pagination';
import { IconButton } from '../../../components/ui/IconButton';
import { getCategories, getProducts, getProduct, setProductStatus } from '../../products/api/products';
import { hasRole } from '../../../lib/session';
import { money, qty } from '../../../lib/format';
import { CategoriesModal } from '../components/CategoriesModal';
import { ProductFormModal } from '../components/ProductFormModal';

const PAGE_SIZE = 25;
const IDLE_FLAG_DAYS = 60;

const STATUS_OPTIONS = [
  { value: '',             label: 'Todos los estados' },
  { value: 'OK',           label: 'OK' },
  { value: 'LOW_STOCK',    label: 'Stock bajo' },
  { value: 'OUT_OF_STOCK', label: 'Sin stock' },
  { value: 'OVERSTOCK',    label: 'Sobrestock' },
];

const IDLE_OPTIONS = [
  { value: '',   label: 'Cualquier rotación' },
  { value: '30', label: 'Sin salidas hace +30 días' },
  { value: '60', label: 'Sin salidas hace +60 días' },
  { value: '90', label: 'Sin salidas hace +90 días' },
];

const num = (v) => (v == null ? null : Number(v));

const SORT_VALUE = {
  sku: (r) => r.sku,
  name: (r) => r.name.toLowerCase(),
  category: (r) => r.category.toLowerCase(),
  list_price: (r) => num(r.list_price),
  margin: (r) => r.margin,
  total_stock: (r) => num(r.total_stock),
  days_since_last_exit: (r) => num(r.days_since_last_exit),
};

export default function Products() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [idleFilter, setIdleFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [page, setPage] = useState(1);

  const [showCategories, setShowCategories] = useState(false);
  const [formState, setFormState] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const canDelete = hasRole('ADMIN');

  const loadCategories = async () => {
    try {
      const data = await getCategories({ includeInactive: true });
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
        idle_days: idleFilter || undefined,
        include_inactive: showInactive ? 'true' : undefined,
      });
      setProducts(data.products);
      setPage(1);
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
  }, [search, categoryFilter, statusFilter, idleFilter, showInactive]);

  const openEditProduct = async (productId) => {
    setError('');
    try {
      const data = await getProduct(productId);
      setFormState({ mode: 'edit', product: data.product });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleActive = async (product) => {
    const next = !product.is_active;
    const msg = next
      ? `¿Reactivar "${product.name}"?`
      : `¿Desactivar "${product.name}"? Solo es posible sin stock ni órdenes de venta abiertas. Su historial se conserva.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setProductStatus(product.product_id, next);
      loadProducts();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  const rows = useMemo(() => {
    const withMargin = products.map((p) => ({
      ...p,
      margin: Number(p.list_price) > 0 ? ((Number(p.list_price) - Number(p.standard_cost)) / Number(p.list_price)) * 100 : null,
    }));
    const value = SORT_VALUE[sort.key];
    return [...withMargin].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [products, sort]);

  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const categoryOptions = [
    { value: '', label: 'Todas las categorías' },
    ...categories.map((c) => ({ value: c.category_id, label: c.is_active ? c.name : `${c.name} (inactiva)` })),
  ];

  const columns = [
    { key: 'sku', label: 'SKU', className: 'font-mono', sortable: true },
    {
      key: 'name', label: 'Nombre', sortable: true,
      render: (value, row) => (
        <span>
          {value}
          {row.is_active && !row.has_bom && (
            <span className="ml-2 text-xs text-warning" title="Sin receta (BOM): no se puede producir automáticamente">Sin receta</span>
          )}
        </span>
      ),
    },
    { key: 'category', label: 'Categoría', sortable: true },
    { key: 'list_price', label: 'Precio', sortable: true, render: (v) => money(v) },
    {
      key: 'margin', label: 'Margen', sortable: true,
      render: (v) => (v == null
        ? '—'
        : <span className={v < 0 ? 'text-danger' : v < 15 ? 'text-warning' : ''}>{v.toFixed(1)}%</span>),
    },
    {
      key: 'total_stock', label: 'Stock', sortable: true,
      render: (value, row) => {
        const reserved = Number(row.total_stock) - Number(row.total_available);
        return (
          <span>
            {qty(value)} <span className="text-xs text-text-secondary">{row.unit_of_measure}</span>
            {reserved > 0 && <span className="block text-xs text-text-secondary">{qty(reserved)} reservado(s)</span>}
          </span>
        );
      },
    },
    {
      key: 'days_since_last_exit', label: 'Última salida', sortable: true,
      render: (v, row) => {
        if (Number(row.total_stock) <= 0) return <span className="text-text-secondary">—</span>;
        const idle = Number(row.days_idle) > IDLE_FLAG_DAYS;
        return (
          <span>
            {v == null ? <span className="text-text-secondary">Sin salidas</span> : `hace ${Number(v)} d`}
            {idle && <span className="block text-xs text-warning">Sin rotación</span>}
          </span>
        );
      },
    },
    {
      key: 'stock_status', label: 'Estado',
      render: (value, row) => (row.is_active ? (
        <span className="flex flex-wrap gap-1">
          <Badge status={value || 'OUT_OF_STOCK'} />
          {row.is_overstock && <Badge status="OVERSTOCK" />}
        </span>
      ) : <Badge variant="neutral" label="Inactivo" />),
    },
    {
      key: 'actions', label: '', className: 'w-28',
      render: (_, row) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <IconButton onClick={() => navigate(`/products/${row.product_id}`)} label="Ver detalle">
            <Eye className="h-4 w-4" />
          </IconButton>
          {canManage && (
            <IconButton onClick={() => openEditProduct(row.product_id)} label="Editar">
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {canDelete && (
            <IconButton
              onClick={() => handleToggleActive(row)}
              label={row.is_active ? 'Desactivar' : 'Reactivar'}
              danger={row.is_active}
            >
              <Power className="h-4 w-4" />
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
        <div className="flex items-center gap-4">
          {canDelete && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Mostrar inactivos
            </label>
          )}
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
                placeholder="Buscar por nombre, SKU o código de barras…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>
            <div className="w-52">
              <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} options={categoryOptions} />
            </div>
            <div className="w-44">
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
            </div>
            <div className="w-56">
              <Select value={idleFilter} onChange={(e) => setIdleFilter(e.target.value)} options={IDLE_OPTIONS} />
            </div>
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            Sobrestock: existencia mayor al punto de reorden + 2 × la cantidad de reorden.
            Sin rotación: con existencia pero sin salidas en el periodo elegido.
          </p>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={pageRows}
          loading={loading}
          keyField="product_id"
          onRowClick={(row) => navigate(`/products/${row.product_id}`)}
          sortKey={sort.key}
          sortDir={sort.dir}
          onSort={handleSort}
          emptyMsg="No se encontraron productos"
        />
        <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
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
        onSaved={(product, created) => {
          setFormState(null);
          if (created) navigate(`/products/${product.product_id}?tab=bom`);
          else loadProducts();
        }}
      />
    </div>
  );
}
