import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';

const WIDE_ROUTES = ['/dashboard', '/materials', '/movements', '/sales', '/purchasing', '/alerts', '/intelligence', '/users'];

export const AppLayout = () => {
  const { pathname } = useLocation();
  const wide = WIDE_ROUTES.includes(pathname);

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <div className={`mx-auto px-8 py-8 ${wide ? 'max-w-[110rem]' : 'max-w-6xl'}`}>
          <Outlet />
        </div>
      </main>
    </div>
  );
};