import { apiFetch } from '../../../lib/client';

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

const post = (path, data) => apiFetch(path, { method: 'POST', body: JSON.stringify(data ?? {}) });

export const getOrders = (params = {}) => apiFetch(`/purchasing${toQuery(params)}`);
export const getOrder = (id) => apiFetch(`/purchasing/${id}`);
export const getOrderHistory = (id) => apiFetch(`/purchasing/${id}/history`);
export const getSuggestions = () => apiFetch('/purchasing/suggestions');

export const createOrder = (data) => post('/purchasing', data);
export const updateOrder = (id, data) =>
  apiFetch(`/purchasing/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const sendOrder = (id) => post(`/purchasing/${id}/send`);
export const receiveOrder = (id, data) => post(`/purchasing/${id}/receive`, data);
export const closePending = (id) => post(`/purchasing/${id}/close-pending`);
export const cancelOrder = (id, reason) => post(`/purchasing/${id}/cancel`, { reason });
