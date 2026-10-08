import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Select } from '../ui/Input';
import { money, fmtDateTime } from '../../lib/format';

export const Pill = ({ children, muted = false }) => (
  <span className={`rounded px-1.5 py-0.5 text-xs ${muted ? 'bg-bg-elevated text-text-secondary line-through' : 'bg-accent/10 text-text-primary'}`}>
    {children}
  </span>
);

export const Arrow = () => <ArrowRight className="h-3 w-3 text-text-secondary" />;

const makeDisplay = (moneyFields) => (field, value, change, side) => {
  const label = side === 'old' ? change.old_label : change.new_label;
  if (label !== undefined && label !== null) return label;
  if (value === null || value === undefined || value === '') return '—';
  if (moneyFields.includes(field)) return money(value);
  if (field === 'is_active') return value ? 'Activo' : 'Inactivo';
  return String(value);
};

function EntryBody({ entry, labels, moneyFields, renderSpecial, createFields, noun, display }) {
  const changes = Object.entries(entry.changes || {});
  const lower = noun.toLowerCase();

  if (entry.action === 'DEACTIVATE') return <p className="text-sm text-text-primary">{noun} <b>desactivado</b></p>;
  if (entry.action === 'REACTIVATE') return <p className="text-sm text-text-primary">{noun} <b>reactivado</b></p>;
  if (entry.action === 'DELETE') return <p className="text-sm text-text-primary">{noun} <b>eliminado</b></p>;

  if (entry.action === 'CREATE') {
    const shown = changes.filter(([k]) => createFields.includes(k));
    return (
      <div>
        <p className="text-sm text-text-primary">{noun} <b>creado</b></p>
        {shown.length > 0 && (
          <p className="mt-1 flex flex-wrap gap-2">
            {shown.map(([field, c]) => (
              <Pill key={field}>{labels[field] || field}: {display(field, c.new, c, 'new')}</Pill>
            ))}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {changes.map(([field, c]) =>
        renderSpecial[field] ? (
          <div key={field}>{renderSpecial[field](c)}</div>
        ) : (
          <p key={field} className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
            <span className="text-text-secondary">{labels[field] || field}:</span>
            <Pill muted>{display(field, c.old, c, 'old')}</Pill>
            <Arrow />
            <Pill>{display(field, c.new, c, 'new')}</Pill>
          </p>
        )
      )}
      {changes.length === 0 && <p className="text-sm text-text-secondary">Cambio de {lower} sin detalle</p>}
    </div>
  );
}

export function HistoryTimeline({
  history, labels, moneyFields = [], filters = [], renderSpecial = {}, createFields = [], noun = 'Registro',
}) {
  const [filter, setFilter] = useState('');
  const display = makeDisplay(moneyFields);
  const active = filters.find((f) => f.value === filter);
  const entries = active ? history.filter(active.match) : history;
  const options = [{ value: '', label: 'Todos los cambios' }, ...filters.map(({ value, label }) => ({ value, label }))];

  return (
    <div>
      {filters.length > 0 && (
        <div className="mb-4 w-56">
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} options={options} />
        </div>
      )}

      {entries.length === 0 ? (
        <p className="py-10 text-center text-sm text-text-secondary">
          {history.length === 0
            ? 'Aún no hay cambios registrados (los registros anteriores a la bitácora no tienen historial).'
            : 'No hay cambios de este tipo.'}
        </p>
      ) : (
        <ol className="relative ml-2 border-l border-bg-border">
          {entries.map((entry) => (
            <li key={entry.log_id} className="mb-5 ml-5">
              <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border border-bg-border bg-accent" />
              <p className="text-xs text-text-secondary">
                {fmtDateTime(entry.changed_at)} · {entry.changed_by_name || 'Sistema'}
              </p>
              <div className="mt-1">
                <EntryBody
                  entry={entry} labels={labels} moneyFields={moneyFields} renderSpecial={renderSpecial}
                  createFields={createFields} noun={noun} display={display}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
