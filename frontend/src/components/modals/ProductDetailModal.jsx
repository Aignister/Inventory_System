import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Table } from '../ui/Table';
import { IconButton } from '../ui/IconButton';
import { getProduct, getProductMovements } from '../../api/products';
import { getMaterials, addBOMItem, removeBOMItem } from '../../api/materials';
import { hasRole } from '../../lib/session';

const UNIT_OPTIONS = ['PZA', 'KIT', 'MT', 'RLL', 'SAC'].map((u) => ({ value: u, label: u }));

const MOVEMENTS_COLUMNS = [
  {
    key: 'moved_at', label: 'Fecha',
    render: (value) => new Date(value).toLocaleString('es-MX'),
  },
  { key: 'movement_type', label: 'Tipo' },
  { key: 'warehouse', label: 'Almacén' },
  { key: 'quantity', label: 'Cantidad' },
  { key: 'moved_by', label: 'Registrado por' },
];

export function ProductDetailModal({ productId, onClose }) {
  const [product, setProduct] = useState(null);
  const [movements, setMovements] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [bomForm, setBomForm] = useState({ material_id: '', quantity_required: '', unit_of_measure: 'PZA' });
  const [bomError, setBomError] = useState('');
  const [savingBom, setSavingBom] = useState(false);

  const canManage = hasRole('ADMIN', 'MANAGER');

  const reloadProduct = async () => {
    const data = await getProduct(productId);
    setProduct(data.product);
  };

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    setError('');
    setBomError('');
    setBomForm({ material_id: '', quantity_required: '', unit_of_measure: 'PZA' });

    Promise.all([getProduct(productId), getProductMovements(productId), getMaterials()])
      .then(([productData, movementsData, materialsData]) => {
        setProduct(productData.product);
        setMovements(movementsData.movements);
        setMaterials(materialsData.materials);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [productId]);

  const handleAddBom = async (e) => {
    e.preventDefault();
    setBomError('');
    if (!bomForm.material_id || !bomForm.quantity_required) {
      setBomError('Selecciona un material y una cantidad');
      return;
    }
    setSavingBom(true);
    try {
      await addBOMItem({
        product_id: productId,
        material_id: bomForm.material_id,
        quantity_required: parseFloat(bomForm.quantity_required),
        unit_of_measure: bomForm.unit_of_measure,
      });
      setBomForm({ material_id: '', quantity_required: '', unit_of_measure: 'PZA' });
      await reloadProduct();
    } catch (err) {
      setBomError(err.message);
    } finally {
      setSavingBom(false);
    }
  };

  const handleRemoveBom = async (bomId) => {
    if (!window.confirm('¿Quitar este material de la receta del producto?')) return;
    setBomError('');
    try {
      await removeBOMItem(bomId);
      await reloadProduct();
    } catch (err) {
      setBomError(err.message);
    }
  };

  const materialOptions = [
    { value: '', label: 'Selecciona un material' },
    ...materials.map((m) => ({ value: m.material_id, label: `${m.sku} — ${m.name}` })),
  ];

  const bomColumns = [
    { key: 'material_sku', label: 'SKU material', className: 'font-mono' },
    { key: 'material_name', label: 'Material' },
    { key: 'quantity_required', label: 'Cantidad' },
    { key: 'unit_of_measure', label: 'Unidad' },
    ...(canManage
      ? [{
          key: 'actions', label: '', className: 'w-12',
          render: (_, row) => (
            <IconButton onClick={() => handleRemoveBom(row.bom_id)} label="Quitar del BOM" danger>
              <Trash2 className="h-4 w-4" />
            </IconButton>
          ),
        }]
      : []),
  ];

  return (
    <Modal isOpen={!!productId} onClose={onClose} title={product ? product.name : 'Producto'} size="xl">
      {loading ? (
        <p className="text-sm text-text-secondary">Cargando…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-danger">{error}</p>
      ) : product ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-3 gap-4 text-sm">
            <Field label="SKU" value={product.sku} mono />
            <Field label="Categoría" value={product.category} />
            <Field label="Unidad" value={product.unit_of_measure} />
            <Field label="Costo estándar" value={`$${Number(product.standard_cost).toFixed(2)}`} />
            <Field label="Precio de lista" value={`$${Number(product.list_price).toFixed(2)}`} />
            <Field label="Lead time" value={`${product.lead_time_days} días`} />
            <Field label="Punto de reorden" value={product.reorder_point} />
            <Field label="Cantidad de reorden" value={product.reorder_quantity} />
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-text-secondary">Materiales requeridos (BOM)</p>
            <Table
              columns={bomColumns}
              data={product.bom || []}
              keyField="bom_id"
              emptyMsg="Sin materiales definidos para este producto"
            />

            {canManage && (
              <form
                onSubmit={handleAddBom}
                className="mt-3 flex flex-wrap items-end gap-2 rounded border border-bg-border p-3"
              >
                <div className="min-w-55 flex-1">
                  <Select
                    label="Material"
                    value={bomForm.material_id}
                    onChange={(e) => setBomForm((f) => ({ ...f, material_id: e.target.value }))}
                    options={materialOptions}
                  />
                </div>
                <div className="w-28">
                  <Input
                    label="Cantidad" type="number" step="0.0001"
                    value={bomForm.quantity_required}
                    onChange={(e) => setBomForm((f) => ({ ...f, quantity_required: e.target.value }))}
                  />
                </div>
                <div className="w-28">
                  <Select
                    label="Unidad"
                    value={bomForm.unit_of_measure}
                    onChange={(e) => setBomForm((f) => ({ ...f, unit_of_measure: e.target.value }))}
                    options={UNIT_OPTIONS}
                  />
                </div>
                <Button type="submit" loading={savingBom} size="sm">
                  <Plus className="h-4 w-4" />
                  Agregar
                </Button>
              </form>
            )}
            {bomError && <p role="alert" className="mt-2 text-xs text-danger">{bomError}</p>}
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-text-secondary">Últimos movimientos</p>
            <Table
              columns={MOVEMENTS_COLUMNS}
              data={movements}
              keyField="movement_id"
              emptyMsg="Sin movimientos registrados"
            />
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

function Field({ label, value, mono = false }) {
  return (
    <div>
      <p className="text-xs text-text-secondary">{label}</p>
      <p className={`text-text-primary ${mono ? 'font-mono' : ''}`}>{value ?? '—'}</p>
    </div>
  );
}