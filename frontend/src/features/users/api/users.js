import { apiFetch } from '../../../lib/client';

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

export const getUsers = (params = {}) => apiFetch(`/users${toQuery(params)}`);
export const getRoles = () => apiFetch('/users/roles');
export const getUserHistory = (id) => apiFetch(`/users/${id}/history`);

export const createUser = (data) => apiFetch('/users', { method: 'POST', body: JSON.stringify(data) });
export const updateUser = (id, data) => apiFetch(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const setUserStatus = (id, isActive) =>
  apiFetch(`/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });
export const resetPassword = (id) => apiFetch(`/users/${id}/reset-password`, { method: 'POST', body: '{}' });

export const changePassword = (data) =>
  apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify(data) });
