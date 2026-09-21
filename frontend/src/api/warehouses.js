import { apiFetch } from '../lib/client';

export const getWarehouses = () => apiFetch('/warehouses');
export const getWarehouse  = (id) => apiFetch(`/warehouses/${id}`);

export const createWarehouse = (data) =>
  apiFetch('/warehouses', { method: 'POST', body: JSON.stringify(data) });

export const updateThresholds = (id, data) =>
  apiFetch(`/warehouses/${id}/thresholds`, { method: 'PUT', body: JSON.stringify(data) });