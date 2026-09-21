import { useEffect, useState } from 'react';
import { Plus, MapPin, SlidersHorizontal } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import ProgressBar from '../components/ui/ProgressBar';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import {
  getWarehouses, getWarehouse, createWarehouse, updateThresholds,
} from '../api/warehouses';
import { hasRole } from '../lib/session';

const STOCK_COLUMNS = [
  { key: 'sku', label: 'SKU' },
  { key: 'product_name', label: 'Producto' },
  { key: 'quantity_on_hand', label: 'Cantidad' },
  {
    key: 'stock_status', label: 'Estado',
    render: (value) => <Badge status={value} />,
  },
];

export default function Warehouses() {
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [thresholdsFor, setThresholdsFor] = useState(null);

  const canCreate  = hasRole('ADMIN');
  const canEditThr = hasRole('ADMIN', 'MANAGER');

  const loadWarehouses = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getWarehouses();
      setWarehouses(data.warehouses);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadWarehouses(); }, []);

  const openDetail = async (warehouseId) => {
    setDetailLoading(true);
    try {
      const data = await getWarehouse(warehouseId);
      setDetail(data.warehouse);
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Almacenes</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Ocupación y stock por almacén
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" />
            Nuevo almacén
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">{error}</p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <p className="text-sm text-text-secondary">Cargando almacenes…</p>
        ) : warehouses.length === 0 ? (
          <p className="text-sm text-text-secondary">No hay almacenes registrados.</p>
        ) : (
          warehouses.map((w) => (
            <Card key={w.warehouse_id}>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold text-text-primary">{w.name}</p>
                    <p className="text-xs text-text-secondary">{w.code}</p>
                  </div>
                  <Badge status={w.occupancy_status || 'OK'} />
                </div>

                {(w.city || w.state) && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-text-secondary">
                    <MapPin className="h-3 w-3" />
                    {[w.city, w.state].filter(Boolean).join(', ')}
                  </p>
                )}

                <div className="mt-4">
                  <ProgressBar value={Number(w.occupancy_pct) || 0} />
                  <p className="mt-1 text-xs text-text-secondary">
                    {Number(w.occupied_volume_m3 || 0).toFixed(1)} / {Number(w.total_capacity_m3).toFixed(1)} m³
                  </p>
                </div>

                <div className="mt-4 flex gap-2">
                  <Button
                    variant="secondary" size="sm" className="flex-1"
                    onClick={() => openDetail(w.warehouse_id)}
                  >
                    Ver stock
                  </Button>
                  {canEditThr && (
                    <Button
                      variant="ghost" size="sm"
                      onClick={() => setThresholdsFor(w)}
                      aria-label="Editar umbrales"
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
          ))
        )}
      </div>

      <Modal
        isOpen={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `Stock — ${detail.name}` : ''}
        size="lg"
      >
        {detailLoading ? (
          <p className="text-sm text-text-secondary">Cargando…</p>
        ) : (
          <Table
            columns={STOCK_COLUMNS}
            data={detail?.stock || []}
            keyField="stock_id"
            emptyMsg="Sin productos registrados en este almacén"
          />
        )}
      </Modal>

      <CreateWarehouseModal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={() => { setShowCreate(false); loadWarehouses(); }}
      />

      <ThresholdsModal
        warehouse={thresholdsFor}
        onClose={() => setThresholdsFor(null)}
        onSaved={() => { setThresholdsFor(null); loadWarehouses(); }}
      />
    </div>
  );
}

function CreateWarehouseModal({ isOpen, onClose, onCreated }) {
  const [form, setForm] = useState({ code: '', name: '', city: '', total_capacity_m3: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.code || !form.name || !form.total_capacity_m3) {
      setError('Código, nombre y capacidad total son requeridos');
      return;
    }
    setSaving(true);
    try {
      await createWarehouse({ ...form, total_capacity_m3: parseFloat(form.total_capacity_m3) });
      setForm({ code: '', name: '', city: '', total_capacity_m3: '' });
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nuevo almacén">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Código" required value={form.code} onChange={handleChange('code')} placeholder="ALM-XXX" />
        <Input label="Nombre" required value={form.name} onChange={handleChange('name')} />
        <Input label="Ciudad" value={form.city} onChange={handleChange('city')} />
        <Input
          label="Capacidad total (m³)" type="number" step="0.01" required
          value={form.total_capacity_m3} onChange={handleChange('total_capacity_m3')}
        />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving} className="mt-2">Crear almacén</Button>
      </form>
    </Modal>
  );
}

function ThresholdsModal({ warehouse, onClose, onSaved }) {
  const [form, setForm] = useState({ alert_threshold_pct: '', critical_threshold_pct: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (warehouse) {
      setForm({
        alert_threshold_pct: warehouse.alert_threshold_pct ?? '',
        critical_threshold_pct: warehouse.critical_threshold_pct ?? '',
      });
      setError('');
    }
  }, [warehouse]);

  const handleChange = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const alertPct = parseFloat(form.alert_threshold_pct);
    const criticalPct = parseFloat(form.critical_threshold_pct);
    if (!alertPct || !criticalPct) {
      setError('Ambos umbrales son requeridos');
      return;
    }
    if (criticalPct <= alertPct) {
      setError('El umbral crítico debe ser mayor que el umbral de alerta');
      return;
    }
    setSaving(true);
    try {
      await updateThresholds(warehouse.warehouse_id, {
        alert_threshold_pct: alertPct,
        critical_threshold_pct: criticalPct,
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={!!warehouse} onClose={onClose} title={warehouse ? `Umbrales — ${warehouse.name}` : ''}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Umbral de alerta (%)" type="number" step="0.01" required
          value={form.alert_threshold_pct} onChange={handleChange('alert_threshold_pct')}
        />
        <Input
          label="Umbral crítico (%)" type="number" step="0.01" required
          value={form.critical_threshold_pct} onChange={handleChange('critical_threshold_pct')}
        />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <Button type="submit" loading={saving} className="mt-2">Guardar umbrales</Button>
      </form>
    </Modal>
  );
}