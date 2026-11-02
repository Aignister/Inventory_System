import { Navigate, useLocation } from 'react-router-dom';
import { getCurrentUser } from '../../lib/session';

export const ProtectedRoute = ({ children, roles }) => {
  const { pathname } = useLocation();
  const token = localStorage.getItem('token');
  if (!token) return <Navigate to="/login" replace />;

  const user = getCurrentUser();
  if (user?.must_change_password && pathname !== '/account') return <Navigate to="/account?force=1" replace />;
  if (roles && !roles.includes(user?.role)) return <Navigate to="/dashboard" replace />;
  return children;
};
