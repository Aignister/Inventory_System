import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Power } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import ProgressBar from '../../../components/ui/ProgressBar';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import { getWarehouse, setWarehouseStatus } from '../api/warehouses';
import { hasRole } from '../../../lib/session';
import { WarehouseFormModal } from '../components/WarehouseFormModal';
import { TransferPanel } from '../components/TransferPanel';
import { WAREHOUSE_TYPE_LABELS, fmtM3 } from '../constants';

const money = (v) => `$${Number(v || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (v) => Number(v || 0);

const baseColumns = (nameKey, extra = []) => [
  { key: 'sku', label: 'SKU', className: 'font-mono' },
  {
    key: nameKey, label: 'Nombre',
    render: (v, row) => (
      <span>
        {v}
        {row.is_active === false && <span className="ml-2 text-xs text-text-secondary">(desactivado)</span>}
      </span>
    ),
  },
  ...extra,
  { key: 'quantity_on_hand', label: 'Existencia', render: (v, r) => `${qty(v)} ${r.unit_of_measure}` },
  { key: 'quantity_reserved', label: 'Reservado', render: (v) => qty(v) },
  { key: 'quantity_available', label: 'Disponible', render: (v) => qty(v) },
  { key: 'occupied_volume_m3', label: 'Volumen', render: (v) => fmtM3(v) },
  { key: 'stock_value', label: 'Valor', render: (v) => money(v) },
];

const PRODUCT_COLUMNS = baseColumns('product_name', [
  { key: 'category', label: 'Categoría' },
]).concat([
  {
    key: 'days_since_exit', label: 'Última salida',
    render: (v) => (v == null ? <span className="text-text-secondary">Sin salidas</span> : `hace ${Number(v)} d`),
  },
]);

const MATERIAL_COLUMNS = baseColumns('material_name');

export default function WarehouseDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [warehouse, setWarehouse] = useState(null);
  const [stock, setStock] = useState({ products: [], materials: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('products');
  const [formState, setFormState] = useState(null);

  const isAdmin = hasRole('ADMIN');
  const canTransfer = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const load = async () => {
    setError('');
    try {
      const data = await getWarehouse(id);
      setWarehouse(data.warehouse);
      setStock(data.stock);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleToggleActive = async () => {
    const next = !warehouse.is_active;
    const msg = next
      ? `¿Reactivar el almacén "${warehouse.name}"?`
      : `¿Desactivar el almacén "${warehouse.name}"? Solo es posible si está vacío y sin órdenes de venta abiertas.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setWarehouseStatus(id, next);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <p className="text-sm text-text-secondary">Cargando almacén…</p>;
  if (!warehouse) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{error || 'Almacén no encontrado'}</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/warehouses')}>Volver</Button>
      </div>
    );
  }

  const totalValue = [...stock.products, ...stock.materials].reduce((s, r) => s + Number(r.stock_value || 0), 0);
  const tabs = [
    { value: 'products', label: `Productos (${stock.products.length})` },
    { value: 'materials', label: `Materiales (${stock.materials.length})` },
    ...(canTransfer && warehouse.is_active ? [{ value: 'transfer', label: 'Transferir' }] : []),
  ];

  return (
    <div>
      <button
        onClick={() => navigate('/warehouses')}
        className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" /> Almacenes
      </button>

      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-text-primary">{warehouse.name}</h1>
            {warehouse.is_active
              ? <Badge status={warehouse.occupancy_status || 'OK'} />
              : <Badge variant="neutral" label="Inactivo" />}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            {warehouse.code} · {WAREHOUSE_TYPE_LABELS[warehouse.warehouse_type]}
            {(warehouse.city || warehouse.state) && ` · ${[warehouse.city, warehouse.state].filter(Boolean).join(', ')}`}
          </p>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setFormState({ mode: 'edit', warehouse })}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
            <Button variant={warehouse.is_active ? 'danger' : 'primary'} onClick={handleToggleActive}>
              <Power className="h-4 w-4" /> {warehouse.is_active ? 'Desactivar' : 'Reactivar'}
            </Button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardBody>
            <ProgressBar value={Number(warehouse.occupancy_pct) || 0} />
            <p className="mt-2 text-xs text-text-secondary">
              {fmtM3(warehouse.occupied_volume_m3)} de {fmtM3(warehouse.capacity_m3)} de capacidad útil
              {warehouse.usable_capacity_m3 && ` (capacidad total ${fmtM3(warehouse.total_capacity_m3)})`}
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              Producto terminado {fmtM3(warehouse.product_volume_m3)} · Materia prima {fmtM3(warehouse.material_volume_m3)}
              {' · '}Umbrales: alerta {Number(warehouse.alert_threshold_pct)}% / crítico {Number(warehouse.critical_threshold_pct)}%
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs text-text-secondary">Valor del inventario (a costo)</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">{money(totalValue)}</p>
            <p className="mt-1 text-xs text-text-secondary">
              {stock.products.length} producto(s) · {stock.materials.length} material(es)
            </p>
          </CardBody>
        </Card>
      </div>

      <div className="mt-6">
        <Tabs tabs={tabs} active={tab} onChange={setTab} />
      </div>

      <div className="mt-4">
        {tab === 'products' && (
          <Table
            columns={PRODUCT_COLUMNS} data={stock.products} keyField="stock_id"
            emptyMsg="Sin productos en este almacén"
          />
        )}
        {tab === 'materials' && (
          <Table
            columns={MATERIAL_COLUMNS} data={stock.materials} keyField="stock_id"
            emptyMsg="Sin materiales en este almacén"
          />
        )}
        {tab === 'transfer' && (
          <TransferPanel warehouse={warehouse} stock={stock} onDone={load} />
        )}
      </div>

      <WarehouseFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); load(); }}
      />
    </div>
  );
}
