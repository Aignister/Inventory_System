import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Pencil, Power, Filter, Star } from 'lucide-react';
import Button from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { IconButton } from '../../../components/ui/IconButton';
import { setSupplierStatus } from '../api/materials';
import { hasRole } from '../../../lib/session';
import { money } from '../../../lib/format';
import { SupplierFormModal } from './SupplierFormModal';

const PREVIEW_COUNT = 4;
const pct = (v) => (v == null ? null : `${(Number(v) * 100).toFixed(0)}%`);

function SupplierCard({ supplier: s, active, canEdit, isAdmin, onFilter, onEdit, onToggle }) {
  const [showAll, setShowAll] = useState(false);
  const materials = s.materials || [];
  const shown = showAll ? materials : materials.slice(0, PREVIEW_COUNT);
  const metrics = [
    s.quality_score != null && `Calidad ${pct(s.quality_score)}`,
    s.on_time_delivery_rate != null && `A tiempo ${pct(s.on_time_delivery_rate)}`,
  ].filter(Boolean);
  const contact = [s.contact_name, s.phone, s.email].filter(Boolean);

  return (
    <li
      className={`rounded-lg border p-4 transition-colors ${active ? 'border-accent bg-accent/5' : 'border-bg-border bg-bg-surface'} ${s.is_active ? '' : 'opacity-60'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-text-primary">
            {s.name}
            {!s.is_active && <span className="ml-2 text-xs font-normal text-text-secondary">(inactivo)</span>}
          </p>
          <p className="mt-0.5 text-xs text-text-secondary">
            {s.code}{s.city && ` · ${s.city}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <IconButton
            onClick={() => onFilter(active ? '' : s.supplier_id)}
            label={active ? 'Quitar filtro de la tabla' : 'Filtrar la tabla por este proveedor'}
            className={active ? 'text-accent' : ''}
          >
            <Filter className="h-4 w-4" />
          </IconButton>
          {canEdit && (
            <IconButton onClick={() => onEdit(s)} label="Editar proveedor"><Pencil className="h-4 w-4" /></IconButton>
          )}
          {isAdmin && (
            <IconButton onClick={() => onToggle(s)} label={s.is_active ? 'Desactivar proveedor' : 'Reactivar proveedor'} danger={s.is_active}>
              <Power className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      </div>

      {(contact.length > 0 || metrics.length > 0) && (
        <div className="mt-2 space-y-0.5 text-xs text-text-secondary">
          {contact.length > 0 && <p className="wrap-break-words">{contact.join(' · ')}</p>}
          {metrics.length > 0 && <p>{metrics.join(' · ')}</p>}
        </div>
      )}

      <div className="mt-3 border-t border-bg-border pt-3">
        <p className="mb-1.5 text-xs font-medium text-text-secondary">
          Surte {materials.length} material(es)
          {Number(s.preferred_count) > 0 && ` · preferido en ${Number(s.preferred_count)}`}
        </p>
        {materials.length === 0 ? (
          <p className="text-xs text-text-secondary">Aún sin materiales vinculados (se vinculan desde el detalle del material).</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {shown.map((m) => (
              <li key={m.material_id} className="flex items-center justify-between gap-3 text-xs">
                <Link to={`/materials/${m.material_id}?tab=suppliers`} className="min-w-0 truncate text-text-primary hover:text-accent hover:underline">
                  {m.is_preferred && <Star className="mr-1 inline h-3 w-3 fill-warning text-warning" aria-label="Preferido" />}
                  {m.name}
                </Link>
                <span className="shrink-0 text-text-secondary">
                  {m.unit_cost != null ? money(m.unit_cost) : '—'}{m.lead_time_days != null && ` · ${m.lead_time_days} d`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {materials.length > PREVIEW_COUNT && (
          <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs text-accent hover:underline">
            {showAll ? 'Ver menos' : `Ver los ${materials.length - PREVIEW_COUNT} restantes`}
          </button>
        )}
      </div>
    </li>
  );
}

export function SuppliersPanel({ suppliers, filterId, onFilter, onChanged }) {
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [formState, setFormState] = useState(null);
  const [error, setError] = useState('');

  const canEdit = hasRole('ADMIN', 'MANAGER');
  const isAdmin = hasRole('ADMIN');

  const needle = search.trim().toLowerCase();
  const visible = suppliers.filter((s) =>
    (showInactive || s.is_active) &&
    (!needle || s.name.toLowerCase().includes(needle) || s.code.toLowerCase().includes(needle) ||
      (s.materials || []).some((m) => m.name.toLowerCase().includes(needle)))
  );
  const activeCount = suppliers.filter((s) => s.is_active).length;
  const inactiveCount = suppliers.length - activeCount;

  const handleToggleActive = async (s) => {
    const next = !s.is_active;
    if (!window.confirm(next ? `¿Reactivar a "${s.name}"?` : `¿Desactivar al proveedor "${s.name}"?`)) return;
    setError('');
    try {
      await setSupplierStatus(s.supplier_id, next);
      if (!next && filterId === s.supplier_id) onFilter('');
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <aside
      className="w-full shrink-0 rounded-lg border border-bg-border bg-bg-elevated/30 p-5 xl:sticky xl:top-0 xl:w-96 xl:self-start"
      aria-label="Proveedores"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Proveedores</h2>
          <p className="text-xs text-text-secondary">{activeCount} activo(s) · qué surte cada uno</p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => setFormState({ mode: 'create' })}>
            <Plus className="h-3.5 w-3.5" /> Nuevo
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        <Input
          placeholder="Buscar proveedor o material…" value={search} onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
        {isAdmin && inactiveCount > 0 && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Mostrar inactivos ({inactiveCount})
          </label>
        )}
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>

      <ul className="mt-4 flex flex-col gap-3 xl:max-h-[calc(100vh-15rem)] xl:overflow-y-auto xl:pr-1">
        {visible.length === 0 && (
          <li className="py-6 text-center text-sm text-text-secondary">Sin proveedores que mostrar.</li>
        )}
        {visible.map((s) => (
          <SupplierCard
            key={s.supplier_id} supplier={s} active={filterId === s.supplier_id}
            canEdit={canEdit} isAdmin={isAdmin}
            onFilter={onFilter} onEdit={(sup) => setFormState({ mode: 'edit', supplier: sup })} onToggle={handleToggleActive}
          />
        ))}
      </ul>

      <SupplierFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); onChanged(); }}
      />
    </aside>
  );
}
