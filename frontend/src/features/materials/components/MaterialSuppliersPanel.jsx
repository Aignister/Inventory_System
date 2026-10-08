import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2, Pencil, Star } from 'lucide-react';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { IconButton } from '../../../components/ui/IconButton';
import { linkSupplier, unlinkSupplier } from '../api/materials';
import { money } from '../../../lib/format';

const EMPTY_FORM = { supplier_id: '', unit_cost: '', lead_time_days: '', is_preferred: false };

export function MaterialSuppliersPanel({ material, links, suppliers, canManage, onChanged, onUseCost }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const editing = links.some((l) => l.supplier_id === form.supplier_id);
  const linkedIds = new Set(links.map((l) => l.supplier_id));

  const costs = links.map((l) => (l.unit_cost == null ? null : Number(l.unit_cost))).filter((c) => c !== null);
  const times = links.map((l) => (l.lead_time_days == null ? null : Number(l.lead_time_days))).filter((t) => t !== null);
  const bestCost = costs.length > 1 ? Math.min(...costs) : null;
  const bestTime = times.length > 1 ? Math.min(...times) : null;

  const supplierOptions = [
    { value: '', label: 'Selecciona un proveedor' },
    ...suppliers
      .filter((s) => s.is_active && (!linkedIds.has(s.supplier_id) || s.supplier_id === form.supplier_id))
      .map((s) => ({ value: s.supplier_id, label: `${s.code} — ${s.name}` })),
  ];

  const save = async (supplierId, data) => {
    setError('');
    setSaving(true);
    try {
      await linkSupplier(material.material_id, supplierId, data);
      setForm(EMPTY_FORM);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.supplier_id) { setError('Selecciona un proveedor'); return; }
    save(form.supplier_id, {
      unit_cost: form.unit_cost === '' ? null : parseFloat(form.unit_cost),
      lead_time_days: form.lead_time_days === '' ? null : parseInt(form.lead_time_days),
      is_preferred: form.is_preferred,
    });
  };

  const makePreferred = (row) =>
    save(row.supplier_id, { unit_cost: row.unit_cost, lead_time_days: row.lead_time_days, is_preferred: true });

  const handleUnlink = async (row) => {
    if (!window.confirm(`¿Desvincular a "${row.name}" de este material?`)) return;
    setError('');
    try {
      await unlinkSupplier(material.material_id, row.supplier_id);
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const startEdit = (row) => setForm({
    supplier_id: row.supplier_id,
    unit_cost: row.unit_cost ?? '', lead_time_days: row.lead_time_days ?? '', is_preferred: row.is_preferred,
  });

  const refCost = Number(material.unit_cost);

  const columns = [
    {
      key: 'name', label: 'Proveedor',
      render: (v, r) => (
        <span>
          {r.is_preferred && <Star className="mr-1 inline h-3.5 w-3.5 fill-warning text-warning" aria-label="Preferido" />}
          {v} <span className="text-xs text-text-secondary">{r.code}</span>
          {!r.is_active && <span className="ml-1 text-xs text-text-secondary">(inactivo)</span>}
        </span>
      ),
    },
    {
      key: 'unit_cost', label: 'Costo',
      render: (v) => (v == null
        ? <span className="text-text-secondary">—</span>
        : <span className={bestCost !== null && Number(v) === bestCost ? 'text-success' : ''}>
            {money(v)}{bestCost !== null && Number(v) === bestCost && <span className="ml-1 text-xs">menor</span>}
          </span>),
    },
    {
      key: 'lead_time_days', label: 'Lead time',
      render: (v) => (v == null
        ? <span className="text-text-secondary">—</span>
        : <span className={bestTime !== null && Number(v) === bestTime ? 'text-success' : ''}>
            {Number(v)} d{bestTime !== null && Number(v) === bestTime && <span className="ml-1 text-xs">menor</span>}
          </span>),
    },
    {
      key: 'quality_score', label: 'Desempeño',
      render: (v, r) => {
        const parts = [
          v != null && `calidad ${(Number(v) * 100).toFixed(0)}%`,
          r.on_time_delivery_rate != null && `a tiempo ${(Number(r.on_time_delivery_rate) * 100).toFixed(0)}%`,
        ].filter(Boolean);
        return parts.length ? <span className="text-xs">{parts.join(' · ')}</span> : <span className="text-text-secondary">—</span>;
      },
    },
    ...(canManage ? [{
      key: 'actions', label: '', className: 'w-40',
      render: (_, row) => (
        <div className="flex items-center gap-1">
          {row.unit_cost != null && Math.abs(Number(row.unit_cost) - refCost) > 0.005 && (
            <Button variant="ghost" size="sm" onClick={() => onUseCost(Number(row.unit_cost))}>Usar costo</Button>
          )}
          {!row.is_preferred && (
            <IconButton onClick={() => makePreferred(row)} label="Marcar como preferido"><Star className="h-4 w-4" /></IconButton>
          )}
          <IconButton onClick={() => startEdit(row)} label="Editar precio y lead time"><Pencil className="h-4 w-4" /></IconButton>
          <IconButton onClick={() => handleUnlink(row)} label="Desvincular proveedor" danger><Trash2 className="h-4 w-4" /></IconButton>
        </div>
      ),
    }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-text-secondary">
        Costo de referencia del material: <b className="text-text-primary">{money(material.unit_cost)}</b> (lo usan las recetas y los movimientos).
        El precio de cada proveedor es informativo; con "Usar costo" lo conviertes en la referencia.
      </p>

      <Table
        columns={columns} data={links} keyField="supplier_id"
        emptyMsg="Sin proveedores. Vincula al menos uno para saber a quién comprarle este material."
      />

      {canManage && (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2 rounded border border-bg-border p-3">
          <div className="min-w-55 flex-1">
            <Select
              label={editing ? 'Proveedor (editando)' : 'Proveedor'} value={form.supplier_id}
              onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}
              options={supplierOptions} disabled={editing}
            />
          </div>
          <div className="w-32">
            <Input
              label="Costo unitario" type="number" step="0.01" min="0"
              value={form.unit_cost} onChange={(e) => setForm((f) => ({ ...f, unit_cost: e.target.value }))}
            />
          </div>
          <div className="w-28">
            <Input
              label="Lead time (d)" type="number" min="0"
              value={form.lead_time_days} onChange={(e) => setForm((f) => ({ ...f, lead_time_days: e.target.value }))}
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 pb-2.5 text-xs text-text-secondary">
            <input
              type="checkbox" checked={form.is_preferred}
              onChange={(e) => setForm((f) => ({ ...f, is_preferred: e.target.checked }))}
            />
            Preferido
          </label>
          <Button type="submit" loading={saving} size="sm">
            <Plus className="h-4 w-4" /> {editing ? 'Actualizar' : 'Vincular'}
          </Button>
          {form.supplier_id && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setForm(EMPTY_FORM)}>Cancelar</Button>
          )}
        </form>
      )}

      {suppliers.filter((s) => s.is_active).length === 0 && canManage && (
        <p className="text-xs text-text-secondary">
          No hay proveedores activos. Créalos desde el panel <Link to="/materials" className="text-accent hover:underline">Proveedores</Link> en Materiales.
        </p>
      )}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
