import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Table } from '../ui/Table';
import { getProduct, getProductMovements } from '../../api/products';

const BOM_COLUMNS = [
  { key: 'material_sku', label: 'SKU material', className: 'font-mono' },
  { key: 'material_name', label: 'Material' },
  { key: 'quantity_required', label: 'Cantidad' },
  { key: 'unit_of_measure', label: 'Unidad' },
];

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    setError('');
    Promise.all([getProduct(productId), getProductMovements(productId)])
      .then(([productData, movementsData]) => {
        setProduct(productData.product);
        setMovements(movementsData.movements);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [productId]);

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
              columns={BOM_COLUMNS}
              data={product.bom || []}
              keyField="bom_id"
              emptyMsg="Sin materiales definidos para este producto"
            />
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