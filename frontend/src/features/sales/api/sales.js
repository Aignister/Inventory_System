import { apiFetch } from '../../../lib/client';

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

const post = (path, data) => apiFetch(path, { method: 'POST', body: JSON.stringify(data ?? {}) });

export const getCustomers = (params = {}) => apiFetch(`/sales/customers${toQuery(params)}`);

export const createCustomer = (data) => post('/sales/customers', data);

export const updateCustomer = (id, data) =>
  apiFetch(`/sales/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setCustomerStatus = (id, isActive) =>
  apiFetch(`/sales/customers/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const getOrders = (params = {}) => apiFetch(`/sales${toQuery(params)}`);

export const getOrder = (id) => apiFetch(`/sales/${id}`);

export const getOrderHistory = (id) => apiFetch(`/sales/${id}/history`);

export const createOrder = (data) => post('/sales', data);

export const updateOrder = (id, data) =>
  apiFetch(`/sales/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const confirmOrder = (id) => post(`/sales/${id}/confirm`);
export const shipOrder = (id, data) => post(`/sales/${id}/ship`, data);
export const closePending = (id) => post(`/sales/${id}/close-pending`);
export const deliverOrder = (id) => post(`/sales/${id}/deliver`);
export const cancelOrder = (id, reason) => post(`/sales/${id}/cancel`, { reason });
export const returnOrder = (id, data) => post(`/sales/${id}/returns`, data);
