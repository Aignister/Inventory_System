import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Power, ArrowLeftRight } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Table } from '../../../components/ui/Table';
import { Tabs } from '../../../components/ui/Tabs';
import {
  getMaterial, getMaterialStock, getMaterialMovements, getMaterialUsage, getMaterialHistory,
  getMaterialSuppliers, getSuppliers, setMaterialStatus, updateMaterial,
} from '../api/materials';
import { hasRole } from '../../../lib/session';
import { money, qty, fmtDate, fmtDateTime } from '../../../lib/format';
import { MaterialFormModal } from '../components/MaterialFormModal';
import { MaterialSuppliersPanel } from '../components/MaterialSuppliersPanel';
import { MaterialHistoryPanel } from '../components/MaterialHistoryPanel';
import { ForecastPanel } from '../../ml/components/ForecastPanel';
import { MovementFormModal } from '../../movements/components/MovementFormModal';

const REFERENCE_LABELS = { MANUAL: 'Manual', SALE: 'Venta', PRODUCTION: 'Producción', PURCHASE: 'Compra', TRANSFER: 'Transferencia' };
const VALID_TABS = ['summary', 'stock', 'suppliers', 'usage', 'forecast', 'movements', 'history'];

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
  { key: 'moved_by', label: 'Registrado por', render: (v) => v || '—' },
];

const Field = ({ label, value, mono = false }) => (
  <div>
    <p className="text-xs text-text-secondary">{label}</p>
    <p className={`text-sm text-text-primary ${mono ? 'font-mono' : ''}`}>{value ?? '—'}</p>
  </div>
);

export default function MaterialDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = VALID_TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'summary';

  const [material, setMaterial] = useState(null);
  const [stock, setStock] = useState([]);
  const [movements, setMovements] = useState([]);
  const [usage, setUsage] = useState([]);
  const [history, setHistory] = useState([]);
  const [links, setLinks] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formState, setFormState] = useState(null);
  const [showMovement, setShowMovement] = useState(false);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const isAdmin = hasRole('ADMIN');
  const canOperate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const load = async () => {
    try {
      const [m, s, mv, u, h, l, sup] = await Promise.all([
        getMaterial(id), getMaterialStock(id), getMaterialMovements(id, 100), getMaterialUsage(id),
        getMaterialHistory(id), getMaterialSuppliers(id), getSuppliers({ includeInactive: true }),
      ]);
      setMaterial(m.material);
      setStock(s.stock);
      setMovements(mv.movements);
      setUsage(u.usage);
      setHistory(h.history);
      setLinks(l.suppliers);
      setSuppliers(sup.suppliers);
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
    const next = !material.is_active;
    const msg = next
      ? `¿Reactivar "${material.name}"?`
      : `¿Desactivar "${material.name}"? Solo es posible sin stock y sin estar en recetas de productos activos. Su historial se conserva.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setMaterialStatus(id, next);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUseCost = async (cost) => {
    if (!window.confirm(`¿Cambiar el costo de referencia de ${money(material.unit_cost)} a ${money(cost)}?`)) return;
    setError('');
    try {
      await updateMaterial(id, { unit_cost: cost });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) return <p className="text-sm text-text-secondary">Cargando material…</p>;
  if (!material) {
    return (
      <div>
        <p role="alert" className="text-sm text-danger">{error || 'Material no encontrado'}</p>
        <Button variant="secondary" className="mt-4" onClick={() => navigate('/materials')}>Volver</Button>
      </div>
    );
  }

  const preferred = links.find((l) => l.is_preferred);
  const noSupplier = material.is_active && links.length === 0;
  const noPreferred = material.is_active && links.length > 0 && !preferred;
  const activeUsage = usage.filter((u) => u.is_active);

  const USAGE_COLUMNS = [
    {
      key: 'name', label: 'Producto',
      render: (v, r) => (
        <Link className="text-accent hover:underline" to={`/products/${r.product_id}?tab=bom`}>
          <span className="font-mono text-xs text-text-secondary">{r.sku}</span> {v}
          {!r.is_active && <span className="ml-1 text-xs text-text-secondary">(inactivo)</span>}
        </Link>
      ),
    },
    { key: 'quantity_required', label: 'Consumo por unidad', render: (v, r) => `${qty(v)} ${r.unit_of_measure}` },
  ];

  const tabs = [
    { value: 'summary', label: 'Resumen' },
    { value: 'stock', label: `Existencias (${stock.length})` },
    { value: 'suppliers', label: `Proveedores (${links.length})` },
    { value: 'usage', label: `Usado en (${usage.length})` },
    { value: 'forecast', label: 'Pronóstico' },
    { value: 'movements', label: 'Movimientos' },
    { value: 'history', label: `Historial (${history.length})` },
  ];

  return (
    <div>
      <button
        onClick={() => navigate('/materials')}
        className="flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
      >
        <ArrowLeft className="h-3 w-3" /> Materiales
      </button>

      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-text-primary">{material.name}</h1>
            {material.is_active
              ? <Badge status={material.stock_status} />
              : <Badge variant="neutral" label="Inactivo" />}
            {material.is_active && material.is_overstock && <Badge status="OVERSTOCK" />}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            <span className="font-mono">{material.sku}</span> · {material.unit_of_measure}
            {preferred && <> · Proveedor preferido: {preferred.name}</>}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {canOperate && material.is_active && (
            <Button variant="secondary" onClick={() => setShowMovement(true)}>
              <ArrowLeftRight className="h-4 w-4" /> Movimiento
            </Button>
          )}
          {canManage && (
            <Button variant="secondary" onClick={() => setFormState({ mode: 'edit', material })}>
              <Pencil className="h-4 w-4" /> Editar
            </Button>
          )}
          {isAdmin && (
            <Button variant={material.is_active ? 'danger' : 'primary'} onClick={handleToggleActive}>
              <Power className="h-4 w-4" /> {material.is_active ? 'Desactivar' : 'Reactivar'}
            </Button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      {(noSupplier || noPreferred) && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-text-primary">
          <span>
            {noSupplier
              ? 'Este material no tiene proveedores vinculados: no se sabe a quién comprarle.'
              : 'Este material tiene proveedores pero ninguno está marcado como preferido.'}
          </span>
          {canManage && <Button variant="secondary" size="sm" onClick={() => setTab('suppliers')}>Ir a proveedores</Button>}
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
                  <Field label="SKU" value={material.sku} mono />
                  <Field label="Unidad de medida" value={material.unit_of_measure} />
                  <Field label="Volumen" value={`${Number(material.volume_m3)} m³`} />
                  <Field label="Peso" value={material.weight_kg != null ? `${Number(material.weight_kg)} kg` : null} />
                  <div className="col-span-2"><Field label="Descripción" value={material.description} /></div>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Costo y proveedores</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Costo de referencia" value={money(material.unit_cost)} />
                  <Field label="Precio del proveedor preferido" value={preferred?.unit_cost != null ? money(preferred.unit_cost) : null} />
                  <Field label="Proveedor preferido" value={preferred?.name} />
                  <Field label="Proveedores vinculados" value={links.length} />
                  <Field label="Usado en recetas de" value={`${activeUsage.length} producto(s) activo(s)`} />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Existencias</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Existencia total" value={`${qty(material.total_stock)} ${material.unit_of_measure}`} />
                  <Field label="Disponible" value={`${qty(material.total_available)} ${material.unit_of_measure}`} />
                  <Field label="Reservado" value={`${qty(material.total_reserved)} ${material.unit_of_measure}`} />
                  <Field label="Almacenes con stock" value={Number(material.warehouses_count)} />
                  <Field
                    label="Último consumo"
                    value={material.days_since_last_issue == null ? 'Sin consumo registrado' : `hace ${Number(material.days_since_last_issue)} día(s)`}
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="mb-3 text-xs font-medium text-text-secondary">Reabastecimiento</p>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Punto de reorden" value={material.reorder_point} />
                  <Field label="Cantidad de reorden" value={material.reorder_quantity} />
                  <Field label="Lead time" value={`${material.lead_time_days} días`} />
                  <Field label="Varianza del lead time" value={`± ${material.lead_time_variance} días`} />
                  <Field label="Creado" value={fmtDate(material.created_at)} />
                </div>
              </CardBody>
            </Card>
          </div>
        )}

        {tab === 'stock' && (
          <Table columns={STOCK_COLUMNS} data={stock} keyField="stock_id" emptyMsg="Este material no tiene existencias en ningún almacén" />
        )}

        {tab === 'suppliers' && (
          <MaterialSuppliersPanel
            material={material} links={links} suppliers={suppliers} canManage={canManage && material.is_active}
            onChanged={load} onUseCost={handleUseCost}
          />
        )}

        {tab === 'usage' && (
          <Table
            columns={USAGE_COLUMNS} data={usage} keyField="bom_id"
            emptyMsg="Ningún producto usa este material en su receta"
          />
        )}

        {tab === 'forecast' && <ForecastPanel itemType="material" id={id} unit={material.unit_of_measure} />}

        {tab === 'movements' && (
          <Table columns={MOVEMENT_COLUMNS} data={movements} keyField="movement_id" emptyMsg="Sin movimientos registrados" />
        )}

        {tab === 'history' && <MaterialHistoryPanel history={history} />}
      </div>

      {canOperate && (
        <MovementFormModal
          isOpen={showMovement} initialMaterialId={id}
          onClose={() => setShowMovement(false)}
          onSaved={() => { setShowMovement(false); load(); }}
        />
      )}

      <MaterialFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); load(); }}
      />
    </div>
  );
}
