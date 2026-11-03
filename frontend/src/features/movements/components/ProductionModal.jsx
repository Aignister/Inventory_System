import { useEffect, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { createProduction } from '../../movements/api/movements';
import { getProducts, getProduct } from '../../products/api/products';
import { getWarehouses } from '../../warehouses/api/warehouses';

const BOM_PREVIEW_COLUMNS = [
  { key: 'material_sku', label: 'SKU material', className: 'font-mono' },
  { key: 'material_name', label: 'Material' },
  { key: 'quantity_required', label: 'Por unidad' },
  { key: 'total_required', label: 'Total requerido' },
  { key: 'unit_of_measure', label: 'Unidad' },
];

export function ProductionModal({ isOpen, onClose, onSaved, initialProductId, initialQuantity, lockProduct = false, submit = createProduction }) {
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [productId, setProductId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [materialsWarehouseId, setMaterialsWarehouseId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [bom, setBom] = useState([]);
  const [loadingBom, setLoadingBom] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setProductId(initialProductId || ''); setWarehouseId(''); setMaterialsWarehouseId(''); setQuantity(initialQuantity ? String(initialQuantity) : ''); setNotes(''); setBom([]); setError('');
    Promise.all([getProducts(), getWarehouses()])
      .then(([p, w]) => { setProducts(p.products); setWarehouses(w.warehouses); })
      .catch((err) => setError(err.message));
  }, [isOpen]);

  useEffect(() => {
    if (!productId) { setBom([]); return; }
    setLoadingBom(true);
    getProduct(productId)
      .then((data) => setBom(data.product.bom || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoadingBom(false));
  }, [productId]);

  const qty = parseFloat(quantity) || 0;
  const bomPreview = bom.map((item) => ({
    ...item,
    total_required: (parseFloat(item.quantity_required) * qty).toFixed(4),
  }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!productId || !warehouseId || !quantity) {
      setError('Producto, almacén y cantidad son requeridos');
      return;
    }
    if (parseFloat(quantity) <= 0) {
      setError('La cantidad debe ser mayor a 0');
      return;
    }
    if (!loadingBom && bom.length === 0) {
      setError('Este producto no tiene una receta (BOM) definida — no se puede producir automáticamente');
      return;
    }

    setSaving(true);
    try {
      await submit({
        product_id: productId,
        warehouse_id: warehouseId,
        materials_warehouse_id: materialsWarehouseId || undefined,
        quantity: parseFloat(quantity),
        notes: notes || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const productOptions = [
    { value: '', label: 'Selecciona un producto' },
    ...products.map((p) => ({ value: p.product_id, label: `${p.sku} — ${p.name}` })),
  ];
  const warehouseOptions = [
    { value: '', label: 'Selecciona un almacén' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Registrar producción" size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <p className="rounded border border-bg-border bg-bg-elevated px-3 py-2 text-xs text-text-secondary">
          Registra unidades producidas de un producto terminado. El sistema descuenta
          automáticamente los materiales de su receta (BOM) del almacén de materia prima, y deja
          un movimiento de salida trazable por cada material consumido.
        </p>

        <Select
          label="Producto" required value={productId} disabled={lockProduct}
          onChange={(e) => setProductId(e.target.value)} options={productOptions}
        />
        <Select
          label="Almacén de producto terminado" required value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)} options={warehouseOptions}
        />
        <Select
          label="Almacén de materia prima"
          value={materialsWarehouseId}
          onChange={(e) => setMaterialsWarehouseId(e.target.value)}
          options={[{ value: '', label: 'El mismo que el de producto terminado' }, ...warehouseOptions.slice(1)]}
        />
        <Input
          label="Cantidad a producir" type="number" step="0.0001" required
          value={quantity} onChange={(e) => setQuantity(e.target.value)}
        />
        <Input
          label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)}
        />

        {productId && (
          <div>
            <p className="mb-2 text-xs font-medium text-text-secondary">
              Materiales que se consumirán (según receta)
            </p>
            {loadingBom ? (
              <p className="text-xs text-text-secondary">Cargando receta…</p>
            ) : (
              <Table
                columns={BOM_PREVIEW_COLUMNS}
                data={bomPreview}
                keyField="bom_id"
                emptyMsg="Este producto no tiene materiales definidos en su receta"
              />
            )}
            <p className="mt-1 text-xs text-text-secondary">
              La disponibilidad real se valida al confirmar — esta tabla es solo una vista previa.
            </p>
          </div>
        )}

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving}>Registrar producción</Button>
      </form>
    </Modal>
  );
}