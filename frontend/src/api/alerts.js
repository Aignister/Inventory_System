import { apiFetch } from '../lib/client';

export const getAlerts = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return apiFetch(`/alerts${query ? `?${query}` : ''}`);
};

export const acknowledgeAlert = (id) =>
  apiFetch(`/alerts/${id}/acknowledge`, { method: 'PATCH' });

export const getAlertRules = () => apiFetch('/alerts/rules');

export const createAlertRule = (data) =>
  apiFetch('/alerts/rules', { method: 'POST', body: JSON.stringify(data) });

export const updateAlertRule = (id, data) =>
  apiFetch(`/alerts/rules/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deactivateAlertRule = (id) =>
  apiFetch(`/alerts/rules/${id}`, { method: 'DELETE' });

export const getRecommendations = (status) =>
  apiFetch(`/alerts/recommendations${status ? `?status=${status}` : ''}`);

export const resolveRecommendation = (id, data) =>
  apiFetch(`/alerts/recommendations/${id}`, { method: 'PATCH', body: JSON.stringify(data) });