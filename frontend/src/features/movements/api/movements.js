import { apiFetch, downloadFile } from '../../../lib/client';

export const getMovementTypes = () => apiFetch('/movements/types');

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

export const getMovements = (params = {}) => apiFetch(`/movements${toQuery(params)}`);

export const getMovement = (id) => apiFetch(`/movements/${id}`);

export const exportMovements = (params = {}) => downloadFile(`/movements/export${toQuery(params)}`, 'movimientos.csv');

export const createMovement = (data) =>
  apiFetch('/movements', { method: 'POST', body: JSON.stringify(data) });

export const createProduction = (data) =>
  apiFetch('/movements/production', { method: 'POST', body: JSON.stringify(data) });

export const createTransfer = (data) =>
  apiFetch('/movements/transfer', { method: 'POST', body: JSON.stringify(data) });
