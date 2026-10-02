import { apiFetch } from '../lib/client';

export const getMovementTypes = () => apiFetch('/movements/types');

export const getMovements = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return apiFetch(`/movements${query ? `?${query}` : ''}`);
};

export const createMovement = (data) =>
  apiFetch('/movements', { method: 'POST', body: JSON.stringify(data) });