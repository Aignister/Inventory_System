import { apiFetch } from '../lib/client';

export const getCategories = () => apiFetch('/products/categories');

export const createCategory = (data) =>
  apiFetch('/products/categories', { method: 'POST', body: JSON.stringify(data) });

export const updateCategory = (id, data) =>
  apiFetch(`/products/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) });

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

export const deleteProduct = (id) =>
  apiFetch(`/products/${id}`, { method: 'DELETE' });

export const getProductMovements = (id, limit = 20) =>
  apiFetch(`/products/${id}/movements?limit=${limit}`);