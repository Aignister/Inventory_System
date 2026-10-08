import { apiFetch } from '../../../lib/client';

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

export const setMaterialStatus = (id, isActive) =>
  apiFetch(`/materials/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const getMaterialStock = (id) => apiFetch(`/materials/${id}/stock`);
export const getMaterialMovements = (id, limit = 100) => apiFetch(`/materials/${id}/movements?limit=${limit}`);
export const getMaterialUsage = (id) => apiFetch(`/materials/${id}/usage`);
export const getMaterialHistory = (id, limit = 100) => apiFetch(`/materials/${id}/history?limit=${limit}`);

export const getMaterialSuppliers = (id) => apiFetch(`/materials/${id}/suppliers`);

export const linkSupplier = (materialId, supplierId, data) =>
  apiFetch(`/materials/${materialId}/suppliers/${supplierId}`, { method: 'PUT', body: JSON.stringify(data) });

export const unlinkSupplier = (materialId, supplierId) =>
  apiFetch(`/materials/${materialId}/suppliers/${supplierId}`, { method: 'DELETE' });

export const getSuppliers = ({ includeInactive = false } = {}) =>
  apiFetch(`/materials/suppliers${includeInactive ? '?include_inactive=true' : ''}`);

export const getSupplier = (id) => apiFetch(`/materials/suppliers/${id}`);

export const createSupplier = (data) =>
  apiFetch('/materials/suppliers', { method: 'POST', body: JSON.stringify(data) });

export const updateSupplier = (id, data) =>
  apiFetch(`/materials/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setSupplierStatus = (id, isActive) =>
  apiFetch(`/materials/suppliers/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const addBOMItem = (data) =>
  apiFetch('/materials/bom', { method: 'POST', body: JSON.stringify(data) });

export const removeBOMItem = (bomId) =>
  apiFetch(`/materials/bom/${bomId}`, { method: 'DELETE' });