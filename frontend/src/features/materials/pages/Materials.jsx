import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Eye, Pencil, Power } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { Pagination } from '../../../components/ui/Pagination';
import { IconButton } from '../../../components/ui/IconButton';
import { getMaterials, getMaterial, getSuppliers, setMaterialStatus } from '../api/materials';
import { hasRole } from '../../../lib/session';
import { money, qty } from '../../../lib/format';
import { MaterialFormModal } from '../components/MaterialFormModal';
import { SuppliersPanel } from '../components/SuppliersPanel';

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
  { value: '',   label: 'Cualquier consumo' },
  { value: '30', label: 'Sin consumo hace +30 días' },
  { value: '60', label: 'Sin consumo hace +60 días' },
  { value: '90', label: 'Sin consumo hace +90 días' },
];

const num = (v) => (v == null ? null : Number(v));

const SORT_VALUE = {
  sku: (r) => r.sku,
  name: (r) => r.name.toLowerCase(),
  preferred_supplier: (r) => (r.preferred_supplier ? r.preferred_supplier.toLowerCase() : null),
  unit_cost: (r) => num(r.unit_cost),
  total_stock: (r) => num(r.total_stock),
  days_since_last_issue: (r) => num(r.days_since_last_issue),
};

export default function Materials() {
  const navigate = useNavigate();
  const [materials, setMaterials] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [idleFilter, setIdleFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const isAdmin = hasRole('ADMIN');

  const loadSuppliers = async () => {
    try {
      const data = await getSuppliers({ includeInactive: true });
      setSuppliers(data.suppliers);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadMaterials = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMaterials({
        search: search || undefined,
        supplier_id: supplierFilter || undefined,
        status: statusFilter || undefined,
        idle_days: idleFilter || undefined,
        include_inactive: showInactive ? 'true' : undefined,
      });
      setMaterials(data.materials);
      setPage(1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadSuppliers(); }, []);

  useEffect(() => {
    const t = setTimeout(loadMaterials, 350);
    return () => clearTimeout(t);
  }, [search, supplierFilter, statusFilter, idleFilter, showInactive]);

  const openEditMaterial = async (materialId) => {
    setError('');
    try {
      const data = await getMaterial(materialId);
      setFormState({ mode: 'edit', material: data.material });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleActive = async (material) => {
    const next = !material.is_active;
    const msg = next
      ? `¿Reactivar "${material.name}"?`
      : `¿Desactivar "${material.name}"? Solo es posible sin stock y sin estar en recetas de productos activos. Su historial se conserva.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setMaterialStatus(material.material_id, next);
      loadMaterials();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  const rows = useMemo(() => {
    const value = SORT_VALUE[sort.key];
    return [...materials].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [materials, sort]);

  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const supplierOptions = [
    { value: '', label: 'Todos los proveedores' },
    ...suppliers.map((s) => ({ value: s.supplier_id, label: s.is_active ? s.name : `${s.name} (inactivo)` })),
  ];

  const columns = [
    { key: 'sku', label: 'SKU', className: 'font-mono', sortable: true },
    { key: 'name', label: 'Nombre', sortable: true },
    {
      key: 'preferred_supplier', label: 'Proveedor preferido', sortable: true,
      render: (value, row) => (value
        ? <span>{value}{Number(row.suppliers_count) > 1 && <span className="ml-1 text-xs text-text-secondary">+{Number(row.suppliers_count) - 1}</span>}</span>
        : <span className="text-warning">{Number(row.suppliers_count) > 0 ? 'Sin preferido' : 'Sin proveedor'}</span>),
    },
    { key: 'unit_cost', label: 'Costo', sortable: true, render: (v) => money(v) },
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
      key: 'days_since_last_issue', label: 'Último consumo', sortable: true,
      render: (v, row) => {
        if (Number(row.total_stock) <= 0) return <span className="text-text-secondary">—</span>;
        const idle = Number(row.days_idle) > IDLE_FLAG_DAYS;
        return (
          <span>
            {v == null ? <span className="text-text-secondary">Sin consumo</span> : `hace ${Number(v)} d`}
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
          <IconButton onClick={() => navigate(`/materials/${row.material_id}`)} label="Ver detalle">
            <Eye className="h-4 w-4" />
          </IconButton>
          {canManage && (
            <IconButton onClick={() => openEditMaterial(row.material_id)} label="Editar">
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {isAdmin && (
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
          <h1 className="text-lg font-semibold text-text-primary">Materiales</h1>
          <p className="mt-1 text-sm text-text-secondary">Materias primas y proveedores</p>
        </div>
        <div className="flex items-center gap-4">
          {isAdmin && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Mostrar inactivos
            </label>
          )}
          {canManage && (
            <Button onClick={() => setFormState({ mode: 'create' })}>
              <Plus className="h-4 w-4" />
              Nuevo material
            </Button>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="min-w-0 flex-1">
        <Card>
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
              <div className="w-52">
                <Select value={supplierFilter} onChange={(e) => setSupplierFilter(e.target.value)} options={supplierOptions} />
              </div>
              <div className="w-44">
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} options={STATUS_OPTIONS} />
              </div>
              <div className="w-56">
                <Select value={idleFilter} onChange={(e) => setIdleFilter(e.target.value)} options={IDLE_OPTIONS} />
              </div>
            </div>
            <p className="mt-2 text-xs text-text-secondary">
              El filtro por proveedor incluye a todos los proveedores vinculados al material, no solo el preferido.
              Sobrestock: existencia mayor al punto de reorden + 2 × la cantidad de reorden.
            </p>
          </CardBody>
        </Card>


        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

          <div className="mt-4">
          <Table
            columns={columns}
            data={pageRows}
            loading={loading}
            keyField="material_id"
            onRowClick={(row) => navigate(`/materials/${row.material_id}`)}
            sortKey={sort.key}
            sortDir={sort.dir}
            onSort={handleSort}
            emptyMsg="No se encontraron materiales"
          />
          <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onChange={setPage} />
          </div>
        </div>

        <SuppliersPanel
          suppliers={suppliers}
          filterId={supplierFilter}
          onFilter={setSupplierFilter}
          onChanged={() => { loadSuppliers(); loadMaterials(); }}
        />
      </div>

      <MaterialFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={(material, created) => {
          setFormState(null);
          if (created) navigate(`/materials/${material.material_id}?tab=suppliers`);
          else loadMaterials();
        }}
      />
    </div>
  );
}
