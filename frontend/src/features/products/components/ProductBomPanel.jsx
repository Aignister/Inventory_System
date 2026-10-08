import { useState } from 'react';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { IconButton } from '../../../components/ui/IconButton';
import { addBOMItem, removeBOMItem } from '../../materials/api/materials';
import { money, qty } from '../../../lib/format';

const EMPTY_FORM = { material_id: '', quantity_required: '' };

export function ProductBomPanel({ product, materials, canManage, onChanged, onUseCost }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const bom = product.bom || [];
  const matById = Object.fromEntries(materials.map((m) => [m.material_id, m]));

  const lines = bom.map((b) => ({ ...b, line_cost: Number(b.quantity_required) * Number(b.unit_cost) }));
  const bomCost = lines.reduce((s, l) => s + l.line_cost, 0);
  const standardCost = Number(product.standard_cost);
  const diff = bomCost - standardCost;

  const producible = bom.length === 0 ? null : Math.min(
    ...bom.map((b) => Math.floor(Number(matById[b.material_id]?.total_available || 0) / Number(b.quantity_required)))
  );
  const limiting = producible === null ? null : bom.find(
    (b) => Math.floor(Number(matById[b.material_id]?.total_available || 0) / Number(b.quantity_required)) === producible
  );

  const usedIds = new Set(bom.map((b) => b.material_id));
  const materialOptions = [
    { value: '', label: 'Selecciona un material' },
    ...materials
      .filter((m) => !usedIds.has(m.material_id) || m.material_id === form.material_id)
      .map((m) => ({ value: m.material_id, label: `${m.sku} — ${m.name}` })),
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.material_id || !(parseFloat(form.quantity_required) > 0)) {
      setError('Selecciona un material y una cantidad mayor a 0');
      return;
    }
    setSaving(true);
    try {
      await addBOMItem({
        product_id: product.product_id,
        material_id: form.material_id,
        quantity_required: parseFloat(form.quantity_required),
      });
      setForm(EMPTY_FORM);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (row) => {
    if (!window.confirm(`¿Quitar "${row.material_name}" de la receta?`)) return;
    setError('');
    try {
      await removeBOMItem(row.bom_id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    { key: 'material_sku', label: 'SKU', className: 'font-mono' },
    { key: 'material_name', label: 'Material' },
    { key: 'quantity_required', label: 'Por unidad', render: (v, r) => `${qty(v)} ${r.unit_of_measure}` },
    { key: 'unit_cost', label: 'Costo unitario', render: (v) => money(v) },
    { key: 'line_cost', label: 'Costo', render: (v) => money(v) },
    ...(canManage ? [{
      key: 'actions', label: '', className: 'w-20',
      render: (_, row) => (
        <div className="flex items-center gap-1">
          <IconButton
            onClick={() => setForm({ material_id: row.material_id, quantity_required: String(Number(row.quantity_required)) })}
            label="Editar cantidad"
          >
            <Pencil className="h-4 w-4" />
          </IconButton>
          <IconButton onClick={() => handleRemove(row)} label="Quitar de la receta" danger>
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
      ),
    }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-xs text-text-secondary">Costo de materiales por unidad</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">{money(bomCost)}</p>
            <p className="mt-1 text-xs text-text-secondary">Costo estándar actual: {money(standardCost)}</p>
            {bom.length > 0 && Math.abs(diff) > 0.005 && (
              <>
                <p className={`mt-1 text-xs ${diff > 0 ? 'text-warning' : 'text-success'}`}>
                  La receta cuesta {money(Math.abs(diff))} {diff > 0 ? 'más' : 'menos'} que el costo estándar
                </p>
                {canManage && (
                  <Button variant="secondary" size="sm" className="mt-2" onClick={() => onUseCost(bomCost)}>
                    Usar como costo estándar
                  </Button>
                )}
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs text-text-secondary">Margen sobre el precio de lista</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {Number(product.list_price) > 0
                ? `${(((Number(product.list_price) - bomCost) / Number(product.list_price)) * 100).toFixed(1)}%`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-text-secondary">Precio de lista: {money(product.list_price)} (costo = materiales)</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs text-text-secondary">Se pueden producir con el stock actual</p>
            <p className="mt-1 text-xl font-semibold text-text-primary">
              {producible === null ? '—' : `${qty(producible)} ${product.unit_of_measure}`}
            </p>
            <p className="mt-1 text-xs text-text-secondary">
              {producible === null
                ? 'Define la receta para calcularlo'
                : `Limita: ${limiting.material_name} (suma de todos los almacenes)`}
            </p>
          </CardBody>
        </Card>
      </div>

      <Table columns={columns} data={lines} keyField="bom_id" emptyMsg="Sin materiales definidos. Agrega los materiales que consume cada unidad." />

      {canManage && (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2 rounded border border-bg-border p-3">
          <div className="min-w-55 flex-1">
            <Select
              label="Material" value={form.material_id}
              onChange={(e) => setForm((f) => ({ ...f, material_id: e.target.value }))}
              options={materialOptions}
            />
          </div>
          <div className="w-32">
            <Input
              label="Cantidad por unidad" type="number" step="0.0001" min="0"
              value={form.quantity_required}
              onChange={(e) => setForm((f) => ({ ...f, quantity_required: e.target.value }))}
            />
          </div>
          <div className="w-28">
            <Input
              label="Unidad (del material)" disabled onChange={() => {}}
              value={matById[form.material_id]?.unit_of_measure || '—'}
            />
          </div>
          <Button type="submit" loading={saving} size="sm">
            <Plus className="h-4 w-4" />
            {usedIds.has(form.material_id) ? 'Actualizar' : 'Agregar'}
          </Button>
          {form.material_id && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setForm(EMPTY_FORM)}>Cancelar</Button>
          )}
        </form>
      )}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
