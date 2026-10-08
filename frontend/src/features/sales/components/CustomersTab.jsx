import { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Power, ListOrdered } from 'lucide-react';
import { Card, CardBody } from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Badge from '../../../components/ui/Badge';
import { Input } from '../../../components/ui/Input';
import { Table } from '../../../components/ui/Table';
import { IconButton } from '../../../components/ui/IconButton';
import { getCustomers, setCustomerStatus } from '../api/sales';
import { hasRole } from '../../../lib/session';
import { money, fmtDate } from '../../../lib/format';
import { SEGMENT_LABELS } from '../constants';
import { CustomerFormModal } from './CustomerFormModal';

export function CustomersTab({ onViewOrders, onChanged }) {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [formState, setFormState] = useState(null);

  const canManage = hasRole('ADMIN', 'MANAGER');
  const isAdmin = hasRole('ADMIN');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getCustomers({ search: search || undefined, include_inactive: showInactive ? 'true' : undefined });
      setCustomers(data.customers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search, showInactive]);

  const handleToggle = async (c) => {
    const next = !c.is_active;
    if (!window.confirm(next ? `¿Reactivar a "${c.name}"?` : `¿Desactivar a "${c.name}"? Solo es posible sin órdenes abiertas. Su historial se conserva.`)) return;
    setError('');
    try {
      await setCustomerStatus(c.customer_id, next);
      load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const columns = [
    { key: 'code', label: 'Código', className: 'font-mono' },
    {
      key: 'name', label: 'Cliente',
      render: (v, c) => (
        <span>{v}{!c.is_active && <span className="ml-2 text-xs text-text-secondary">(inactivo)</span>}
          <span className="block text-xs text-text-secondary">{[c.email, c.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</span>
        </span>
      ),
    },
    { key: 'segment', label: 'Segmento', render: (v) => SEGMENT_LABELS[v] || v },
    { key: 'city', label: 'Ciudad', render: (v, c) => [v, c.state].filter(Boolean).join(', ') || '—' },
    { key: 'orders_count', label: 'Órdenes', render: (v, c) => (<span>{Number(v)}{Number(c.open_orders) > 0 && <span className="ml-1 text-xs text-warning">({Number(c.open_orders)} abiertas)</span>}</span>) },
    { key: 'total_sold', label: 'Total vendido', render: (v) => money(v) },
    { key: 'last_order_date', label: 'Última orden', render: (v) => (v ? fmtDate(v) : <span className="text-text-secondary">—</span>) },
    {
      key: 'actions', label: '', className: 'w-28',
      render: (_, c) => (
        <div className="flex items-center gap-1">
          <IconButton onClick={() => onViewOrders(c.customer_id)} label="Ver sus órdenes"><ListOrdered className="h-4 w-4" /></IconButton>
          {canManage && <IconButton onClick={() => setFormState({ mode: 'edit', customer: c })} label="Editar"><Pencil className="h-4 w-4" /></IconButton>}
          {isAdmin && (
            <IconButton onClick={() => handleToggle(c)} label={c.is_active ? 'Desactivar' : 'Reactivar'} danger={c.is_active}>
              <Power className="h-4 w-4" />
            </IconButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <Card>
        <CardBody>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-60 flex-1">
              <Input placeholder="Buscar por nombre, código o correo…" value={search} onChange={(e) => setSearch(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
            </div>
            {isAdmin && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary">
                <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
                Mostrar inactivos
              </label>
            )}
            {canManage && (
              <Button onClick={() => setFormState({ mode: 'create' })}><Plus className="h-4 w-4" /> Nuevo cliente</Button>
            )}
          </div>
        </CardBody>
      </Card>

      {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

      <div className="mt-4">
        <Table columns={columns} data={customers} loading={loading} keyField="customer_id" emptyMsg="No se encontraron clientes" />
      </div>

      <CustomerFormModal
        state={formState}
        onClose={() => setFormState(null)}
        onSaved={() => { setFormState(null); load(); onChanged?.(); }}
      />
    </div>
  );
}

export const CustomerStatusBadge = ({ active }) => (active ? null : <Badge variant="neutral" label="Inactivo" />);
