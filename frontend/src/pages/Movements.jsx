import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import { Input, Select } from '../components/ui/Input';
import { Table } from '../components/ui/Table';
import { getMovements, getMovementTypes } from '../api/movements';
import { getWarehouses } from '../api/warehouses';
import { hasRole } from '../lib/session';
import { MovementFormModal } from '../components/modals/MovementsFormModal';

const TYPE_LABELS = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  TRANSFER: 'Transferencia',
  ADJUSTMENT: 'Ajuste',
  RETURN: 'Devolución',
};

export default function Movements() {
  const [movements, setMovements] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [types, setTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [typeFilter, setTypeFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [showForm, setShowForm] = useState(false);

  const canCreate = hasRole('ADMIN', 'MANAGER', 'OPERATOR');

  const loadFilterOptions = async () => {
    try {
      const [w, t] = await Promise.all([getWarehouses(), getMovementTypes()]);
      setWarehouses(w.warehouses);
      setTypes(t.types);
    } catch (err) {
      setError(err.message);
    }
  };

  const loadMovements = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMovements({
        movement_type: typeFilter || undefined,
        warehouse_id: warehouseFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      setMovements(data.movements);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadFilterOptions(); }, []);

  useEffect(() => {
    const t = setTimeout(loadMovements, 200);
    return () => clearTimeout(t);
  }, [typeFilter, warehouseFilter, dateFrom, dateTo]);

  const typeOptions = [
    { value: '', label: 'Todos los tipos' },
    ...types.map((t) => ({ value: t, label: TYPE_LABELS[t] || t })),
  ];

  const warehouseOptions = [
    { value: '', label: 'Todos los almacenes' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];

  const columns = [
    {
      key: 'moved_at', label: 'Fecha',
      render: (value) => new Date(value).toLocaleString('es-MX'),
    },
    {
      key: 'movement_type', label: 'Tipo',
      render: (value) => <Badge status={value} />,
    },
    {
      key: 'item', label: 'Ítem',
      render: (_, row) => {
        const sku = row.product_sku || row.material_sku;
        const name = row.product_name || row.material_name;
        return sku ? `${sku} — ${name}` : (name || '—');
      },
    },
    { key: 'category_at_movement', label: 'Categoría', render: (v) => v || '—' },
    {
      key: 'warehouse', label: 'Almacén',
      render: (_, row) => row.warehouse_dest
        ? `${row.warehouse} → ${row.warehouse_dest}`
        : row.warehouse,
    },
    { key: 'quantity', label: 'Cantidad' },
    { key: 'moved_by', label: 'Registrado por', render: (v) => v || '—' },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Movimientos</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Historial de entradas, salidas, transferencias y ajustes de inventario
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" />
            Nuevo movimiento
          </Button>
        )}
      </div>

      <Card className="mt-6">
        <CardBody>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} options={typeOptions} />
            </div>
            <div className="w-56">
              <Select value={warehouseFilter} onChange={(e) => setWarehouseFilter(e.target.value)} options={warehouseOptions} />
            </div>
            <div className="w-40">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>
            <span className="pb-2 text-xs text-text-secondary">a</span>
            <div className="w-40">
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table
          columns={columns}
          data={movements}
          loading={loading}
          keyField="movement_id"
          emptyMsg="No se encontraron movimientos"
        />
      </div>

      {canCreate && (
        <MovementFormModal
          isOpen={showForm}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); loadMovements(); }}
        />
      )}
    </div>
  );
}