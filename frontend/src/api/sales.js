import { apiFetch } from '../lib/client';

export const getCustomers = (search) =>
  apiFetch(`/sales/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`);

export const createCustomer = (data) =>
  apiFetch('/sales/customers', { method: 'POST', body: JSON.stringify(data) });

export const updateCustomer = (id, data) =>
  apiFetch(`/sales/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteCustomer = (id) =>
  apiFetch(`/sales/customers/${id}`, { method: 'DELETE' });

export const getOrders = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return apiFetch(`/sales${query ? `?${query}` : ''}`);
};

export const getOrder = (id) => apiFetch(`/sales/${id}`);

export const createOrder = (data) =>
  apiFetch('/sales', { method: 'POST', body: JSON.stringify(data) });

export const updateOrderStatus = (id, status) =>
  apiFetch(`/sales/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });