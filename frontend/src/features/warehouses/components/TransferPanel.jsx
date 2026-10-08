import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, GripVertical, Trash2, Package, Boxes } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { IconButton } from '../../../components/ui/IconButton';
import { getWarehouses, getWarehouse } from '../api/warehouses';
import { createTransfer } from '../../movements/api/movements';
import { WAREHOUSE_TYPE_LABELS, fmtM3 } from '../constants';

const num = (v) => Number(v || 0);

const acceptsKind = (warehouse, kind) =>
  !(warehouse?.warehouse_type === 'RAW_MATERIAL' && kind === 'product') &&
  !(warehouse?.warehouse_type === 'FINISHED_GOODS' && kind === 'material');

const toItems = (stock) => [
  ...(stock?.products || []).map((p) => ({
    key: `product:${p.product_id}`, kind: 'product', id: p.product_id,
    sku: p.sku, name: p.product_name, unit: p.unit_of_measure,
    volume: num(p.volume_m3), onHand: num(p.quantity_on_hand), available: num(p.quantity_available),
  })),
  ...(stock?.materials || []).map((m) => ({
    key: `material:${m.material_id}`, kind: 'material', id: m.material_id,
    sku: m.sku, name: m.material_name, unit: m.unit_of_measure,
    volume: num(m.volume_m3), onHand: num(m.quantity_on_hand), available: num(m.quantity_available),
  })),
];

function ProjectedBar({ title, capacity, current, delta }) {
  const after = current + delta;
  const over = after > capacity + 1e-9;
  const pct = (v) => Math.min(Math.max((v / capacity) * 100, 0), 100);
  const base = delta >= 0 ? current : after;
  const changed = Math.abs(delta);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs text-text-secondary">{title}</span>
        <span className={`font-mono text-xs font-medium ${over ? 'text-danger' : 'text-text-primary'}`}>
          {((after / capacity) * 100).toFixed(1)}%
        </span>
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-bg-elevated">
        <div className="h-2 bg-accent transition-all" style={{ width: `${pct(base)}%` }} />
        {changed > 0 && (
          <div
            className={`h-2 transition-all ${over ? 'bg-danger' : delta > 0 ? 'bg-warning' : 'bg-success'}`}
            style={{ width: `${Math.min(pct(changed), 100 - pct(base))}%` }}
          />
        )}
      </div>
      <p className="mt-1 text-xs text-text-secondary">
        {fmtM3(current)} → <span className={over ? 'text-danger' : 'text-text-primary'}>{fmtM3(after)}</span> de {fmtM3(capacity)}
      </p>
    </div>
  );
}

export function TransferPanel({ warehouse, stock, onDone }) {
  const [warehouses, setWarehouses] = useState([]);
  const [destId, setDestId] = useState('');
  const [dest, setDest] = useState(null);
  const [pending, setPending] = useState([]);
  const [prompt, setPrompt] = useState(null);
  const [promptError, setPromptError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getWarehouses()
      .then((d) => setWarehouses(d.warehouses.filter((w) => w.warehouse_id !== warehouse.warehouse_id)))
      .catch((err) => setError(err.message));
  }, [warehouse.warehouse_id]);

  const loadDest = (id) =>
    getWarehouse(id)
      .then((d) => setDest(d))
      .catch((err) => setError(err.message));

  useEffect(() => {
    setPending([]);
    setDest(null);
    if (destId) loadDest(destId);
  }, [destId]);

  const items = useMemo(() => toItems(stock), [stock]);
  const itemByKey = useMemo(() => Object.fromEntries(items.map((i) => [i.key, i])), [items]);
  const pendingQty = (key) => pending.find((p) => p.key === key)?.qty || 0;
  const remaining = (item) => item.available - pendingQty(item.key);

  const pendingVolume = pending.reduce((s, p) => s + p.qty * p.volume, 0);
  const destAccepts = (kind) => acceptsKind(dest?.warehouse, kind);

  const openPrompt = (item) => {
    setError('');
    setSuccess('');
    if (!destId) { setError('Primero selecciona el almacén destino'); return; }
    if (!destAccepts(item.kind)) {
      setError(`El almacén destino (${WAREHOUSE_TYPE_LABELS[dest.warehouse.warehouse_type]}) no admite ${item.kind === 'product' ? 'productos' : 'materia prima'}`);
      return;
    }
    if (remaining(item) <= 0) { setError('No queda stock disponible de este ítem para transferir'); return; }
    setPromptError('');
    setPrompt({ item, qty: '' });
  };

  const confirmPrompt = (e) => {
    e.preventDefault();
    const qty = parseFloat(prompt.qty);
    const max = remaining(prompt.item);
    if (!(qty > 0)) { setPromptError('La cantidad debe ser mayor a 0'); return; }
    if (qty > max + 1e-9) { setPromptError(`Máximo disponible: ${max}`); return; }
    setPending((list) => {
      const existing = list.find((p) => p.key === prompt.item.key);
      return existing
        ? list.map((p) => (p.key === existing.key ? { ...p, qty: p.qty + qty } : p))
        : [...list, { ...prompt.item, qty }];
    });
    setPrompt(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const item = itemByKey[e.dataTransfer.getData('text/plain')];
    if (item) openPrompt(item);
  };

  const destCapacity = num(dest?.warehouse.capacity_m3);
  const overCapacity = dest && num(dest.warehouse.occupied_volume_m3) + pendingVolume > destCapacity + 1e-9;

  const handleConfirm = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const res = await createTransfer({
        warehouse_id: warehouse.warehouse_id,
        warehouse_dest_id: destId,
        notes: notes || undefined,
        items: pending.map((p) => ({
          [p.kind === 'product' ? 'product_id' : 'material_id']: p.id,
          quantity: p.qty,
        })),
      });
      setSuccess(`Transferencia registrada (${res.movements.length} ítem(s)).`);
      setPending([]);
      setNotes('');
      await loadDest(destId);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const destItems = toItems(dest?.stock);
  const destOptions = [
    { value: '', label: 'Selecciona el almacén destino' },
    ...warehouses.map((w) => ({ value: w.warehouse_id, label: `${w.name} (${w.code})` })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-text-secondary">
        Arrastra un ítem del almacén origen hacia el destino (o usa el botón →), indica la cantidad
        y confirma. Verás la ocupación proyectada de ambos almacenes antes de transferir.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-text-secondary">Origen</p>
            <p className="text-sm font-semibold text-text-primary">{warehouse.name}</p>
            <div className="mt-3">
              <ProjectedBar
                title="Ocupación proyectada"
                capacity={num(warehouse.capacity_m3)}
                current={num(warehouse.occupied_volume_m3)}
                delta={-pendingVolume}
              />
            </div>
            <div className="mt-4 flex max-h-96 flex-col gap-2 overflow-auto">
              {items.length === 0 && (
                <p className="py-6 text-center text-sm text-text-secondary">Este almacén no tiene stock para transferir.</p>
              )}
              {items.map((item) => {
                const left = remaining(item);
                const blocked = !!dest && !destAccepts(item.kind);
                return (
                  <div
                    key={item.key}
                    draggable={left > 0 && !blocked}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', item.key); e.dataTransfer.effectAllowed = 'move'; }}
                    className={`flex items-center gap-2 rounded border border-bg-border bg-bg-elevated px-3 py-2 ${
                      left > 0 && !blocked ? 'cursor-grab active:cursor-grabbing' : 'opacity-50'
                    }`}
                  >
                    <GripVertical className="h-4 w-4 shrink-0 text-text-secondary" />
                    {item.kind === 'product'
                      ? <Package className="h-4 w-4 shrink-0 text-accent" aria-label="Producto" />
                      : <Boxes className="h-4 w-4 shrink-0 text-warning" aria-label="Material" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-text-primary">{item.name}</p>
                      <p className="text-xs text-text-secondary">
                        <span className="font-mono">{item.sku}</span> · Disponible {left} {item.unit}
                      </p>
                    </div>
                    <IconButton onClick={() => openPrompt(item)} label="Transferir">
                      <ArrowRight className="h-4 w-4" />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>

        <Card className={dragOver ? 'border-accent' : ''}>
          <CardBody>
            <div
              onDragOver={(e) => { if (destId) { e.preventDefault(); setDragOver(true); } }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`-m-2 rounded p-2 transition-colors ${dragOver ? 'bg-accent/10' : ''}`}
            >
              <Select
                label="Destino" value={destId}
                onChange={(e) => setDestId(e.target.value)} options={destOptions}
              />
              {dest ? (
                <>
                  <p className="mt-1 text-xs text-text-secondary">
                    {WAREHOUSE_TYPE_LABELS[dest.warehouse.warehouse_type]}
                  </p>
                  <div className="mt-3">
                    <ProjectedBar
                      title="Ocupación proyectada"
                      capacity={destCapacity}
                      current={num(dest.warehouse.occupied_volume_m3)}
                      delta={pendingVolume}
                    />
                  </div>
                  <div className="mt-4 flex max-h-96 flex-col gap-2 overflow-auto">
                    {pending.map((p) => (
                      <div key={p.key} className="flex items-center gap-2 rounded border border-accent/40 bg-accent/10 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-text-primary">{p.name}</p>
                          <p className="text-xs text-text-secondary">
                            <span className="font-mono">{p.sku}</span> · +{p.qty} {p.unit} (pendiente)
                          </p>
                        </div>
                      </div>
                    ))}
                    {destItems.map((item) => (
                      <div key={item.key} className="flex items-center gap-2 rounded border border-bg-border px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-text-primary">{item.name}</p>
                          <p className="text-xs text-text-secondary">
                            <span className="font-mono">{item.sku}</span> · {item.onHand} {item.unit}
                          </p>
                        </div>
                      </div>
                    ))}
                    {pending.length === 0 && destItems.length === 0 && (
                      <p className="py-6 text-center text-sm text-text-secondary">Almacén vacío. Suelta aquí los ítems.</p>
                    )}
                  </div>
                </>
              ) : (
                <p className="py-10 text-center text-sm text-text-secondary">
                  Selecciona un almacén destino para empezar.
                </p>
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      {pending.length > 0 && (
        <Card>
          <CardBody>
            <p className="text-sm font-semibold text-text-primary">Transferencia pendiente</p>
            <div className="mt-3 flex flex-col gap-1">
              {pending.map((p) => (
                <div key={p.key} className="flex items-center justify-between text-sm">
                  <span className="text-text-primary">
                    <span className="font-mono text-xs text-text-secondary">{p.sku}</span> {p.name}
                  </span>
                  <span className="flex items-center gap-2 text-text-primary">
                    {p.qty} {p.unit} · {fmtM3(p.qty * p.volume)}
                    <IconButton
                      onClick={() => setPending((l) => l.filter((x) => x.key !== p.key))}
                      label="Quitar" danger
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-end gap-3">
              <div className="flex-1">
                <Input label="Notas (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <Button onClick={handleConfirm} loading={saving} disabled={overCapacity}>
                Confirmar transferencia ({fmtM3(pendingVolume)})
              </Button>
            </div>
            {overCapacity && (
              <p role="alert" className="mt-2 text-xs text-danger">
                La capacidad útil del destino no alcanza para esta transferencia. Quita ítems o elige otro destino.
              </p>
            )}
          </CardBody>
        </Card>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {success && <p role="status" className="text-sm text-success">{success}</p>}

      <Modal
        isOpen={!!prompt}
        onClose={() => setPrompt(null)}
        title={prompt ? `Transferir — ${prompt.item.name}` : ''}
        size="sm"
      >
        {prompt && (
          <form onSubmit={confirmPrompt} className="flex flex-col gap-4">
            <p className="text-xs text-text-secondary">
              Disponible en origen: {remaining(prompt.item)} {prompt.item.unit}
            </p>
            <Input
              label={`Cantidad (${prompt.item.unit})`} type="number" step="0.0001" min="0" autoFocus required
              value={prompt.qty} onChange={(e) => setPrompt((p) => ({ ...p, qty: e.target.value }))}
            />
            <button
              type="button"
              className="self-start text-xs text-accent hover:underline"
              onClick={() => setPrompt((p) => ({ ...p, qty: String(remaining(p.item)) }))}
            >
              Transferir todo lo disponible
            </button>
            {promptError && <p role="alert" className="text-xs text-danger">{promptError}</p>}
            <Button type="submit">Agregar a la transferencia</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
