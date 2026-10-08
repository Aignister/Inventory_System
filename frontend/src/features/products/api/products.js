import { apiFetch } from '../../../lib/client';

export const getCategories = ({ includeInactive = false } = {}) =>
  apiFetch(`/products/categories${includeInactive ? '?include_inactive=true' : ''}`);

export const createCategory = (data) =>
  apiFetch('/products/categories', { method: 'POST', body: JSON.stringify(data) });

export const updateCategory = (id, data) =>
  apiFetch(`/products/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setCategoryStatus = (id, isActive) =>
  apiFetch(`/products/categories/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const deleteCategory = (id) =>
  apiFetch(`/products/categories/${id}`, { method: 'DELETE' });

export const getProducts = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return apiFetch(`/products${query ? `?${query}` : ''}`);
};

export const getProduct = (id) => apiFetch(`/products/${id}`);

export const createProduct = (data) =>
  apiFetch('/products', { method: 'POST', body: JSON.stringify(data) });

export const updateProduct = (id, data) =>
  apiFetch(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setProductStatus = (id, isActive) =>
  apiFetch(`/products/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const getProductHistory = (id, limit = 100) =>
  apiFetch(`/products/${id}/history?limit=${limit}`);

export const getProductStock = (id) => apiFetch(`/products/${id}/stock`);

export const getProductMovements = (id, limit = 20) =>
  apiFetch(`/products/${id}/movements?limit=${limit}`);