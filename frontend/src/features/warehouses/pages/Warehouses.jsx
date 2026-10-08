import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, MapPin, SlidersHorizontal, Pencil, Power } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import ProgressBar from '../../../components/ui/ProgressBar';
import { IconButton } from '../../../components/ui/IconButton';
import { getWarehouses, setWarehouseStatus } from '../api/warehouses';
import { hasRole } from '../../../lib/session';
import { WarehouseFormModal } from '../components/WarehouseFormModal';
import { ThresholdsModal } from '../components/ThresholdsModal';
import { WAREHOUSE_TYPE_LABELS, fmtM3 } from '../constants';

export default function Warehouses() {
  const navigate = useNavigate();
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  const [formState, setFormState] = useState(null);
  const [thresholdsFor, setThresholdsFor] = useState(null);

  const isAdmin = hasRole('ADMIN');
  const canEditThr = hasRole('ADMIN', 'MANAGER');

  const loadWarehouses = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getWarehouses({ includeInactive: showInactive });
      setWarehouses(data.warehouses);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadWarehouses(); }, [showInactive]);

  const handleToggleActive = async (w) => {
    const next = !w.is_active;
    const msg = next
      ? `¿Reactivar el almacén "${w.name}"?`
      : `¿Desactivar el almacén "${w.name}"? Solo es posible si está vacío y sin órdenes de venta abiertas.`;
    if (!window.confirm(msg)) return;
    setError('');
    try {
      await setWarehouseStatus(w.warehouse_id, next);
      loadWarehouses();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Almacenes</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Ocupación, stock y transferencias por almacén
          </p>
        </div>
        <div className="flex items-center gap-4">
          {isAdmin && (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
              <input
                type="checkbox" checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
              />
              Mostrar inactivos
            </label>
          )}
          {isAdmin && (
            <Button onClick={() => setFormState({ mode: 'create' })}>
              <Plus className="h-4 w-4" />
              Nuevo almacén
            </Button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          <p className="text-sm text-text-secondary">Cargando almacenes…</p>
        ) : warehouses.length === 0 ? (
          <p className="text-sm text-text-secondary">No hay almacenes registrados.</p>
        ) : (
          warehouses.map((w) => (
            <Card key={w.warehouse_id} className={w.is_active ? '' : 'opacity-60'}>
              <CardBody>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-text-primary">{w.name}</p>
                    <p className="text-xs text-text-secondary">
                      {w.code} · {WAREHOUSE_TYPE_LABELS[w.warehouse_type] || w.warehouse_type}
                    </p>
                  </div>
                  {w.is_active
                    ? <Badge status={w.occupancy_status || 'OK'} />
                    : <Badge variant="neutral" label="Inactivo" />}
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
                    {fmtM3(w.occupied_volume_m3)} / {fmtM3(w.capacity_m3)} (capacidad útil)
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Producto {fmtM3(w.product_volume_m3)} · Materia prima {fmtM3(w.material_volume_m3)}
                  </p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {w.products_count} producto(s) · {w.materials_count} material(es) en stock
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Button
                    variant="secondary" size="sm" className="flex-1"
                    onClick={() => navigate(`/warehouses/${w.warehouse_id}`)}
                  >
                    Ver detalle
                  </Button>
                  {isAdmin && (
                    <IconButton onClick={() => setFormState({ mode: 'edit', warehouse: w })} label="Editar">
                      <Pencil className="h-4 w-4" />
                    </IconButton>
                  )}
                  {canEditThr && w.is_active && (
                    <IconButton onClick={() => setThresholdsFor(w)} label="Editar umbrales">
                      <SlidersHorizontal className="h-4 w-4" />
                    </IconButton>
                  )}
                  {isAdmin && (
                    <IconButton
                      onClick={() => handleToggleActive(w)}
                      label={w.is_active ? 'Desactivar' : 'Reactivar'}
                      danger={w.is_active}
                    >
                      <Power className="h-4 w-4" />
                    </IconButton>
                  )}
                </div>
              </CardBody>
            </Card>
          ))
        )}
      </div>

      <WarehouseFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); loadWarehouses(); }}
      />

      <ThresholdsModal
        warehouse={thresholdsFor}
        onClose={() => setThresholdsFor(null)}
        onSaved={() => { setThresholdsFor(null); loadWarehouses(); }}
      />
    </div>
  );
}
