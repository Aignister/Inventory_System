import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Warehouses from './pages/Warehouses';
import Products from './pages/Products';
import Materials from './pages/Materials';
import Movements from './pages/Movements';
import Sales from './pages/Sales';
import Alerts from './pages/Alerts';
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
          <Route path="/dashboard"  element={<Dashboard />} />
          <Route path="/warehouses" element={<Warehouses />} />
          <Route path="/products"   element={<Products />} />
          <Route path="/materials"  element={<Materials />} />
          <Route path="/movements"  element={<Movements />} />
          <Route path="/sales"      element={<Sales />} />
          <Route path="/alerts"     element={<Alerts />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;