import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Power, Factory, ArrowLeftRight } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import {
  getProduct, getProductStock, getProductMovements, getProductHistory,
  getCategories, setProductStatus, updateProduct,
} from '../api/products';
import { getMaterials } from '../../materials/api/materials';
import { hasRole } from '../../../lib/session';
import { money, qty, fmtDate, fmtDateTime } from '../../../lib/format';
import { ProductFormModal } from '../components/ProductFormModal';
import { ProductionModal } from '../../movements/components/ProductionModal';
import { MovementFormModal } from '../../movements/components/MovementFormModal';
import { ProductBomPanel } from '../components/ProductBomPanel';
import { ProductHistoryPanel } from '../components/ProductHistoryPanel';
import { ForecastPanel } from '../../ml/components/ForecastPanel';

const REFERENCE_LABELS = { MANUAL: 'Manual', SALE: 'Venta', PRODUCTION: 'Producción', PURCHASE: 'Compra', TRANSFER: 'Transferencia' };
const VALID_TABS = ['summary', 'stock', 'bom', 'forecast', 'movements', 'history'];

const STOCK_COLUMNS = [
  {
    key: 'warehouse', label: 'Almacén',
    render: (v, r) => <Link className="text-accent hover:underline" to={`/warehouses/${r.warehouse_id}`}>{v} <span className="text-text-secondary">({r.code})</span></Link>,
  },
  { key: 'quantity_on_hand', label: 'Existencia', render: (v) => qty(v) },
  { key: 'quantity_reserved', label: 'Reservado', render: (v) => qty(v) },
  { key: 'quantity_available', label: 'Disponible', render: (v) => qty(v) },
  { key: 'occupied_volume_m3', label: 'Volumen', render: (v) => `${Number(v).toFixed(2)} m³` },
  { key: 'stock_value', label: 'Valor', render: (v) => money(v) },
  { key: 'last_exit_at', label: 'Última salida', render: (v) => (v ? fmtDate(v) : <span className="text-text-secondary">Sin salidas</span>) },
];

const MOVEMENT_COLUMNS = [
  { key: 'moved_at', label: 'Fecha', render: (v) => fmtDateTime(v) },
  { key: 'movement_type', label: 'Tipo', render: (v) => <Badge status={v} /> },
  { key: 'warehouse', label: 'Almacén', render: (v, r) => (r.warehouse_dest ? `${v} → ${r.warehouse_dest}` : v) },
  { key: 'quantity', label: 'Cantidad', render: (v) => qty(v) },
  {
    key: 'balance_after', label: 'Saldo',
    render: (v, r) => (v == null ? '—' : r.balance_after_dest != null ? `${qty(v)} → ${qty(r.balance_after_dest)}` : qty(v)),
  },
  { key: 'reference_type', label: 'Origen', render: (v) => REFERENCE_LABELS[v] || v || '—' },
  { key: 'category_at_movement', label: 'Categoría en ese momento', render: (v) => v || '—' },
  { key: 'moved_by', label: 'Registrado por', render: (v) => v || '—' },
];

const Field = ({ label, value, mono = false }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <p className={`text-sm text-text-primary ${mono ? 'font-mono' : ''}`}>{value ?? '—'}</p>
  </div>
);

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = VALID_TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'summary';

  const [product, setProduct] = useState(null);
  const [stock, setStock] = useState([]);
  const [movements, setMovements] = useState([]);
  const [history, setHistory] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formState, setFormState] = useState(null);
  const [showProduction, setShowProduction] = useState(false);
  const [showMovement, setShowMovement] = useState(false);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const isAdmin = hasRole('ADMIN');
  const canOperate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const load = async () => {
    try {
      const [p, s, m, h, mat, cat] = await Promise.all([
        getProduct(id), getProductStock(id), getProductMovements(id, 100),
        getProductHistory(id), getMaterials(), getCategories({ includeInactive: true }),
      ]);
      setProduct(p.product);
      setStock(s.stock);
      setMovements(m.movements);
      setHistory(h.history);
      setMaterials(mat.materials);
      setCategories(cat.categories);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const setTab = (value) => setSearchParams(value === 'summary' ? {} : { tab: value }, { replace: true });

  const handleToggleActive = async () => {
    const next = !product.is_active;
    const msg = next
      ? `¿Reactivar "${product.name}"?`
      : `¿Desactivar "${product.name}"? Solo es posible sin stock ni órdenes de venta abiertas. Su historial se conserva.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setProductStatus(id, next);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUseBomCost = async (cost) => {
    if (!window.confirm(`¿Cambiar el costo estándar de ${money(product.standard_cost)} a ${money(cost)}?`)) return;
    setError('');
    try {
      await updateProduct(id, { standard_cost: Number(cost.toFixed(4)) });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <p className="text-sm text-text-secondary">Cargando producto…</p>;
  if (!product) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{error || 'Producto no encontrado'}</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/products')}>Volver</Button>
      </div>
    );
  }

  const lastCategoryChange = history.find((h) => h.changes?.category_id);
  const createdEntry = history.find((h) => h.action === 'CREATE');
  const categorySince = lastCategoryChange?.changed_at || createdEntry?.changed_at || product.created_at;
  const previousCategory = lastCategoryChange?.changes.category_id.old_label;

  const margin = Number(product.list_price) > 0
    ? ((Number(product.list_price) - Number(product.standard_cost)) / Number(product.list_price)) * 100
    : null;

  const bomMissing = product.is_active && (product.bom || []).length === 0;
  const tabs = [
    { value: 'summary', label: 'Resumen' },
    { value: 'stock', label: `Existencias (${stock.length})` },
    { value: 'bom', label: `Receta (${(product.bom || []).length})` },
    { value: 'forecast', label: 'Pronóstico' },
    { value: 'movements', label: 'Movimientos' },
    { value: 'history', label: `Historial (${history.length})` },
  ];

  return (
    <div>
      <button
        onClick={() => navigate('/products')}
        className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" /> Productos
      </button>

      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-text-primary">{product.name}</h1>
            {product.is_active
              ? <Badge status={product.stock_status} />
              : <Badge variant="neutral" label="Inactivo" />}
            {product.is_active && product.is_overstock && <Badge status="OVERSTOCK" />}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            <span className="font-mono">{product.sku}</span> · {product.category}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {canOperate && product.is_active && (
            <>
              <Button variant="secondary" onClick={() => setShowProduction(true)} disabled={bomMissing}>
                <Factory className="h-4 w-4" /> Producir
              </Button>
              <Button variant="secondary" onClick={() => setShowMovement(true)}>
                <ArrowLeftRight className="h-4 w-4" /> Movimiento
              </Button>
            </>
          )}
          {canManage && (
            <Button variant="secondary" onClick={() => setFormState({ mode: 'edit', product })}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
          )}
          {isAdmin && (
            <Button variant={product.is_active ? 'danger' : 'primary'} onClick={handleToggleActive}>
              <Power className="h-4 w-4" /> {product.is_active ? 'Desactivar' : 'Reactivar'}
            </Button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      {bomMissing && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary">
          <span>Este producto no tiene receta (BOM): no se puede producir automáticamente.</span>
          <Button variant="secondary" size="sm" onClick={() => setTab('bom')}>Definir receta</Button>
        </div>
      )}

      <div className="mt-6">
        <Tabs tabs={tabs} active={tab} onChange={setTab} />
      </div>

      <div className="mt-4">
        {tab === 'summary' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Identificación</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="SKU" value={product.sku} mono />
                  <Field label="Código de barras" value={product.barcode} mono />
                  <div>
                    <p className="text-xs text-text-secondary">Categoría</p>
                    <p className="text-sm text-text-primary">{product.category}</p>
                    <p className="text-xs text-text-secondary">
                      desde {fmtDate(categorySince)}{previousCategory && ` · antes: ${previousCategory}`}
                    </p>
                  </div>
                  <Field label="Unidad de medida" value={product.unit_of_measure} />
                  <Field label="Volumen" value={`${Number(product.volume_m3)} m³`} />
                  <Field label="Peso" value={product.weight_kg != null ? `${Number(product.weight_kg)} kg` : null} />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Costos y precios</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Costo estándar" value={money(product.standard_cost)} />
                  <Field label="Precio de lista" value={money(product.list_price)} />
                  <Field label="Margen bruto" value={margin === null ? null : `${margin.toFixed(1)}%`} />
                  <Field label="Costo de materiales (receta)" value={money((product.bom || []).reduce((s, b) => s + Number(b.quantity_required) * Number(b.unit_cost), 0))} />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Existencias</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Existencia total" value={`${qty(product.total_stock)} ${product.unit_of_measure}`} />
                  <Field label="Disponible" value={`${qty(product.total_available)} ${product.unit_of_measure}`} />
                  <Field label="Reservado" value={`${qty(product.total_reserved)} ${product.unit_of_measure}`} />
                  <Field label="Almacenes con stock" value={Number(product.warehouses_count)} />
                  <Field
                    label="Última salida"
                    value={product.days_since_last_exit == null ? 'Sin salidas registradas' : `hace ${Number(product.days_since_last_exit)} día(s)`}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Reabastecimiento</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Punto de reorden" value={product.reorder_point} />
                  <Field label="Cantidad de reorden" value={product.reorder_quantity} />
                  <Field label="Lead time" value={`${product.lead_time_days} días`} />
                  <Field label="Creado" value={fmtDate(product.created_at)} />
                </div>
              </CardBody>
            </Card>
          </div>
        )}

        {tab === 'stock' && (
          <Table columns={STOCK_COLUMNS} data={stock} keyField="stock_id" emptyMsg="Este producto no tiene existencias en ningún almacén" />
        )}

        {tab === 'bom' && (
          <ProductBomPanel
            product={product} materials={materials} canManage={canManage}
            onChanged={load} onUseCost={handleUseBomCost}
          />
        )}

        {tab === 'forecast' && <ForecastPanel itemType="product" id={id} unit={product.unit_of_measure} />}

        {tab === 'movements' && (
          <Table columns={MOVEMENT_COLUMNS} data={movements} keyField="movement_id" emptyMsg="Sin movimientos registrados" />
        )}

        {tab === 'history' && <ProductHistoryPanel history={history} />}
      </div>

      {canOperate && (
        <>
          <ProductionModal
            isOpen={showProduction} initialProductId={id}
            onClose={() => setShowProduction(false)}
            onSaved={() => { setShowProduction(false); load(); }}
          />
          <MovementFormModal
            isOpen={showMovement} initialProductId={id}
            onClose={() => setShowMovement(false)}
            onSaved={() => { setShowMovement(false); load(); }}
          />
        </>
      )}

      <ProductFormModal
        state={formState}
        categories={categories}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); load(); }}
      />
    </div>
  );
}
