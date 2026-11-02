import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Warehouse, Package, Boxes,
  ArrowLeftRight, ShoppingCart, Truck, Bell, BrainCircuit, LogOut, Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/client';
import { ROLE_LABELS } from '../../features/users/constants';

const NAV_ITEMS = [
  { to: '/dashboard',    label: 'Dashboard',   icon: LayoutDashboard },
  { to: '/warehouses',   label: 'Almacenes',   icon: Warehouse },
  { to: '/products',     label: 'Productos',   icon: Package },
  { to: '/materials',    label: 'Materiales',  icon: Boxes },
  { to: '/movements',    label: 'Movimientos', icon: ArrowLeftRight },
  { to: '/sales',        label: 'Ventas',      icon: ShoppingCart },
  { to: '/purchasing',   label: 'Compras',     icon: Truck },
  { to: '/alerts',       label: 'Alertas',     icon: Bell },
  { to: '/intelligence', label: 'Inteligencia', icon: BrainCircuit },
  { to: '/users',        label: 'Usuarios',    icon: Users, roles: ['ADMIN'] },
];

const SUMMARY_REFRESH_MS = 60 * 1000;

export const Sidebar = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [alerts, setAlerts] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => apiFetch('/alerts/summary')
      .then((d) => { if (!cancelled) setAlerts(d.summary); })
      .catch(() => {});
    load();
    const id = setInterval(load, SUMMARY_REFRESH_MS);
    window.addEventListener('alerts:changed', load);
    return () => { cancelled = true; clearInterval(id); window.removeEventListener('alerts:changed', load); };
  }, [pathname]);

  const user = JSON.parse(localStorage.getItem('user') || 'null');

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      navigate('/login', { replace: true });
    }
  };

  const initials = user
    ? `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase()
    : '?';

  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-bg-border bg-bg-surface">
      <div className="px-5 py-5">
        <p className="text-sm font-semibold text-text-primary">Sistema de Inventarios</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(user?.role)).map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) => `
                  flex items-center gap-3 rounded px-3 py-2 text-sm transition-colors
                  ${isActive
                    ? 'bg-accent/10 text-accent'
                    : 'text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
                  }
                `}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {to === '/alerts' && alerts?.pending > 0 && (
                  <span
                    className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold text-white ${
                      alerts.pending_critical > 0 ? 'bg-danger' : 'bg-warning'
                    }`}
                    aria-label={`${alerts.pending} alertas pendientes`}
                  >
                    {alerts.pending > 99 ? '99+' : alerts.pending}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-bg-border px-3 py-3">
        <div className="flex items-center gap-3 rounded px-2 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-bg-elevated text-xs font-medium text-text-primary">
            {initials}
          </span>
          <NavLink to="/account" className="min-w-0 flex-1" title="Mi cuenta">
            <p className="truncate text-sm text-text-primary">
              {user ? `${user.first_name} ${user.last_name}` : 'Usuario'}
            </p>
            <p className="truncate text-xs text-text-secondary">{ROLE_LABELS[user?.role] || user?.role || ''}</p>
          </NavLink>
          <button
            onClick={handleLogout}
            className="rounded p-1.5 text-text-secondary transition-colors hover:bg-bg-elevated hover:text-danger"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};