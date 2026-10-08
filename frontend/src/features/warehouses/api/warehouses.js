import { apiFetch } from '../../../lib/client';

export const getWarehouses = ({ includeInactive = false } = {}) =>
  apiFetch(`/warehouses${includeInactive ? '?include_inactive=true' : ''}`);

export const getWarehouse = (id) => apiFetch(`/warehouses/${id}`);

export const createWarehouse = (data) =>
  apiFetch('/warehouses', { method: 'POST', body: JSON.stringify(data) });

export const updateWarehouse = (id, data) =>
  apiFetch(`/warehouses/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setWarehouseStatus = (id, isActive) =>
  apiFetch(`/warehouses/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const updateThresholds = (id, data) =>
  apiFetch(`/warehouses/${id}/thresholds`, { method: 'PUT', body: JSON.stringify(data) });
