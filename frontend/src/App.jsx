import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './features/dashboard/pages/Dashboard';
import Warehouses from './features/warehouses/pages/Warehouses';
import WarehouseDetail from './features/warehouses/pages/WarehouseDetail';
import Products from './features/products/pages/Products';
import ProductDetail from './features/products/pages/ProductDetail';
import Materials from './features/materials/pages/Materials';
import MaterialDetail from './features/materials/pages/MaterialDetail';
import Movements from './features/movements/pages/Movements';
import Sales from './features/sales/pages/Sales';
import SalesOrderDetail from './features/sales/pages/SalesOrderDetail';
import Purchasing from './features/purchasing/pages/Purchasing';
import PurchaseOrderDetail from './features/purchasing/pages/PurchaseOrderDetail';
import Alerts from './features/alerts/pages/Alerts';
import Users from './features/users/pages/Users';
import Intelligence from './features/ml/pages/Intelligence';
import Account from './pages/Account';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/layout/ProtectedRoute';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard"      element={<Dashboard />} />
          <Route path="/warehouses"     element={<Warehouses />} />
          <Route path="/warehouses/:id" element={<WarehouseDetail />} />
          <Route path="/products"       element={<Products />} />
          <Route path="/products/:id"   element={<ProductDetail />} />
          <Route path="/materials"      element={<Materials />} />
          <Route path="/materials/:id"  element={<MaterialDetail />} />
          <Route path="/movements"      element={<Movements />} />
          <Route path="/sales"          element={<Sales />} />
          <Route path="/sales/:id"      element={<SalesOrderDetail />} />
          <Route path="/purchasing"      element={<Purchasing />} />
          <Route path="/purchasing/:id"  element={<PurchaseOrderDetail />} />
          <Route path="/alerts"         element={<Alerts />} />
          <Route path="/intelligence"   element={<Intelligence />} />
          <Route path="/account"        element={<Account />} />
          <Route path="/users"          element={<ProtectedRoute roles={['ADMIN']}><Users /></ProtectedRoute>} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;