import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { IconButton } from '../../../components/ui/IconButton';
import { createOrder, updateOrder } from '../api/purchasing';
import { getMaterials, getSupplier } from '../../materials/api/materials';
import { getWarehouses } from '../../warehouses/api/warehouses';
import { money, qty } from '../../../lib/format';

const emptyLine = () => ({ material_id: '', quantity_ordered: '', unit_cost: '' });
const dateOnly = (v) => (v ? String(v).slice(0, 10) : '');

export function PurchaseFormModal({ state, onClose, suppliers, onSaved }) {
  const isEdit = state?.mode === 'edit';
  const [supplierId, setSupplierId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [reference, setReference] = useState('');
  const [taxPct, setTaxPct] = useState('16');
  const [notes, setNotes] = useState('');
  const [origin, setOrigin] = useState('MANUAL');
  const [lines, setLines] = useState([emptyLine()]);
  const [materials, setMaterials] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [linked, setLinked] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setError('');
    if (state.mode === 'edit') {
      const o = state.order;
      setSupplierId(o.supplier_id); setWarehouseId(o.warehouse_id || '');
      setOrderDate(dateOnly(o.order_date)); setExpectedDate(dateOnly(o.expected_date));
      setReference(o.supplier_reference || ''); setTaxPct(String(Number(o.tax_rate) * 100));
      setNotes(o.notes || ''); setOrigin(o.origin);
      setLines(o.lines.map((l) => ({
        material_id: l.material_id, quantity_ordered: String(Number(l.quantity_ordered)), unit_cost: String(Number(l.unit_cost)),
      })));
    } else {
      const p = state.prefill || {};
      setSupplierId(p.supplier_id || ''); setWarehouseId(''); setOrderDate(''); setExpectedDate('');
      setReference(''); setTaxPct('16'); setNotes(''); setOrigin(p.origin || 'MANUAL');
      setLines(p.lines?.length ? p.lines.map((l) => ({
        material_id: l.material_id, quantity_ordered: String(l.quantity_ordered), unit_cost: l.unit_cost != null ? String(l.unit_cost) : '',
      })) : [emptyLine()]);
    }
    Promise.all([getMaterials(), getWarehouses()])
      .then(([m, w]) => {
        setMaterials(m.materials);
        setWarehouses(w.warehouses.filter((x) => x.warehouse_type !== 'FINISHED_GOODS'));
      })
      .catch((err) => setError(err.message));
  }, [state]);

  useEffect(() => {
    if (!state || !supplierId) { setLinked({}); return; }
    let cancelled = false;
    getSupplier(supplierId)
      .then((d) => { if (!cancelled) setLinked(Object.fromEntries(d.materials.map((m) => [m.material_id, m]))); })
      .catch(() => { if (!cancelled) setLinked({}); });
    return () => { cancelled = true; };
  }, [state, supplierId]);

  const costFor = (materialId) => {
    const link = linked[materialId];
    if (link?.unit_cost != null) return String(Number(link.unit_cost));
    const m = materials.find((x) => x.material_id === materialId);
    return m ? String(Number(m.unit_cost)) : '';
  };

  const changeSupplier = (value) => {
    setSupplierId(value);
    setLines((prev) => prev.map((l) => ({ ...l, unit_cost: '' })));
  };

  useEffect(() => {
    setLines((prev) => prev.map((l) => (l.material_id && l.unit_cost === '' ? { ...l, unit_cost: costFor(l.material_id) } : l)));
  }, [linked, materials]);

  const updateLine = (index, field, value) => {
    setLines((prev) => prev.map((line, i) => {
      if (i !== index) return line;
      const updated = { ...line, [field]: value };
      if (field === 'material_id') updated.unit_cost = value ? costFor(value) : '';
      return updated;
    }));
  };

  const addLine = () => setLines((prev) => [...prev, emptyLine()]);
  const removeLine = (index) => setLines((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));

  const lineTotal = (l) => (parseFloat(l.quantity_ordered) || 0) * (parseFloat(l.unit_cost) || 0);
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
  const tax = subtotal * ((parseFloat(taxPct) || 0) / 100);
  const total = subtotal + tax;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!supplierId) { setError('Selecciona un proveedor'); return; }

    const validLines = lines.filter((l) => l.material_id && l.quantity_ordered);
    if (validLines.length === 0) { setError('Agrega al menos una línea de material con su cantidad'); return; }
    const ids = validLines.map((l) => l.material_id);
    if (new Set(ids).size !== ids.length) { setError('No puedes repetir el mismo material en más de una línea'); return; }
    for (const l of validLines) {
      if (!(parseFloat(l.quantity_ordered) > 0)) { setError('Las cantidades deben ser mayores a 0'); return; }
      if (l.unit_cost !== '' && !(parseFloat(l.unit_cost) >= 0)) { setError('El costo unitario no puede ser negativo'); return; }
    }
    const tax_pct = parseFloat(taxPct);
    if (!(tax_pct >= 0 && tax_pct < 100)) { setError('El IVA debe estar entre 0 y 99.99%'); return; }
    if (orderDate && expectedDate && expectedDate < orderDate) { setError('La fecha esperada no puede ser anterior a la fecha de la orden'); return; }

    const payload = {
      supplier_id: supplierId,
      warehouse_id: warehouseId || null,
      order_date: orderDate || undefined,
      expected_date: expectedDate || null,
      supplier_reference: reference || null,
      tax_rate: tax_pct / 100,
      notes: notes || null,
      ...(isEdit ? {} : { origin }),
      lines: validLines.map((l) => ({
        material_id: l.material_id,
        quantity_ordered: parseFloat(l.quantity_ordered),
        unit_cost: l.unit_cost === '' ? undefined : parseFloat(l.unit_cost),
      })),
    };

    setSaving(true);
    try {
      const res = isEdit ? await updateOrder(state.order.order_id, payload) : await createOrder(payload);
      onSaved(res.order, !isEdit);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const supplierOptions = [
    { value: '', label: 'Selecciona un proveedor' },
    ...suppliers.filter((s) => s.is_active || s.supplier_id === supplierId).map((s) => ({ value: s.supplier_id, label: `${s.name} (${s.code})` })),
  ];
  const warehouseOptions = [
    { value: '', label: 'Definir al recibir' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: w.name })),
  ];
  const materialOptions = useMemo(() => {
    const active = materials.filter((m) => m.is_active);
    const mine = active.filter((m) => linked[m.material_id]);
    const others = active.filter((m) => !linked[m.material_id]);
    const opt = (m, tag) => ({ value: m.material_id, label: `${m.sku} — ${m.name}${tag}` });
    return [
      { value: '', label: 'Selecciona un material' },
      ...mine.map((m) => opt(m, '')),
      ...others.map((m) => opt(m, supplierId ? ' (no vinculado al proveedor)' : '')),
    ];
  }, [materials, linked, supplierId]);

  return (
    <Modal isOpen={!!state} onClose={onClose} title={isEdit ? `Editar ${state.order.order_number}` : 'Nueva orden de compra'} size="xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <Select label="Proveedor" required value={supplierId} onChange={(e) => changeSupplier(e.target.value)} options={supplierOptions} />
          </div>
          <Input label="Referencia del proveedor" value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} placeholder="Cotización o folio" />

          <div className="col-span-3">
            <Select label="Almacén destino" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} options={warehouseOptions} />
          </div>

          <Input label="Fecha de orden" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          <Input label="Fecha esperada" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          <Input label="IVA (%)" type="number" step="0.01" min="0" max="99.99" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
        </div>
        <p className="-mt-2 text-xs text-text-secondary">
          Si dejas vacía la fecha esperada se calcula con el tiempo de entrega del proveedor al enviar la orden.
        </p>

        <div>
          <p className="mb-2 text-xs font-medium text-text-secondary">Materiales a comprar</p>
          <div className="flex flex-col gap-2">
            {lines.map((line, index) => {
              const link = linked[line.material_id];
              const agreed = link?.unit_cost != null ? Number(link.unit_cost) : null;
              const cost = parseFloat(line.unit_cost);
              const differs = agreed !== null && Number.isFinite(cost) && Math.abs(cost - agreed) > 1e-9;
              const unit = materials.find((m) => m.material_id === line.material_id)?.unit_of_measure;
              return (
                <div key={index} className="rounded border border-bg-border p-3">
                  <div className="flex items-end gap-2">
                    <div className="min-w-50 flex-1">
                      <Select label="Material" value={line.material_id} onChange={(e) => updateLine(index, 'material_id', e.target.value)} options={materialOptions} />
                    </div>
                    <div className="w-28">
                      <Input label={unit ? `Cantidad (${unit})` : 'Cantidad'} type="number" step="0.0001" min="0" value={line.quantity_ordered}
                        onChange={(e) => updateLine(index, 'quantity_ordered', e.target.value)} />
                    </div>
                    <div className="w-28">
                      <Input label="Costo unit." type="number" step="0.0001" min="0" value={line.unit_cost}
                        onChange={(e) => updateLine(index, 'unit_cost', e.target.value)} />
                    </div>
                    <div className="w-28 pb-2 text-right text-sm text-text-primary">{money(lineTotal(line))}</div>
                    <IconButton onClick={() => removeLine(index)} label="Quitar línea" danger className="mb-0.5">
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                  {line.material_id && supplierId && (
                    <p className={`mt-1.5 text-xs ${differs ? 'text-warning' : 'text-text-secondary'}`}>
                      {agreed !== null
                        ? `Costo pactado con el proveedor: ${money(agreed)}${link.lead_time_days ? ` · entrega en ${link.lead_time_days} días` : ''}${differs ? ' — estás usando un costo distinto' : ''}`
                        : 'Este proveedor no tiene el material vinculado: se usa el costo estándar del material.'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={addLine}>
            <Plus className="h-4 w-4" />
            Agregar línea
          </Button>
        </div>

        <Input label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />

        <div className="ml-auto w-full max-w-xs border-t border-bg-border pt-3 text-sm">
          <div className="flex justify-between text-text-secondary"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          <div className="flex justify-between text-text-secondary"><span>IVA ({parseFloat(taxPct) || 0}%)</span><span>{money(tax)}</span></div>
          <div className="mt-1 flex justify-between text-base font-semibold text-text-primary"><span>Total</span><span>{money(total)}</span></div>
          <p className="mt-1 text-right text-xs text-text-secondary">{qty(lines.filter((l) => l.material_id).length)} material(es)</p>
        </div>

        {error && <p role="alert" className="text-xs text-danger">{error}</p>}

        <Button type="submit" loading={saving}>{isEdit ? 'Guardar cambios' : 'Crear orden (borrador)'}</Button>
      </form>
    </Modal>
  );
}
