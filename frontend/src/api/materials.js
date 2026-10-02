import { apiFetch } from '../lib/client';

export const getMaterials = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return apiFetch(`/materials${query ? `?${query}` : ''}`);
};

export const getMaterial = (id) => apiFetch(`/materials/${id}`);

export const createMaterial = (data) =>
  apiFetch('/materials', { method: 'POST', body: JSON.stringify(data) });

export const updateMaterial = (id, data) =>
  apiFetch(`/materials/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteMaterial = (id) =>
  apiFetch(`/materials/${id}`, { method: 'DELETE' });

export const getSuppliers = () => apiFetch('/materials/suppliers');

export const createSupplier = (data) =>
  apiFetch('/materials/suppliers', { method: 'POST', body: JSON.stringify(data) });

export const updateSupplier = (id, data) =>
  apiFetch(`/materials/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteSupplier = (id) =>
  apiFetch(`/materials/suppliers/${id}`, { method: 'DELETE' });

export const addBOMItem = (data) =>
  apiFetch('/materials/bom', { method: 'POST', body: JSON.stringify(data) });

export const removeBOMItem = (bomId) =>
  apiFetch(`/materials/bom/${bomId}`, { method: 'DELETE' });