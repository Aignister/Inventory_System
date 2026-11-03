import { apiFetch } from '../../../lib/client';

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

export const getAlerts = (params = {}) => apiFetch(`/alerts${toQuery(params)}`);

export const getAlertSummary = () => apiFetch('/alerts/summary');

export const acknowledgeAlerts = (alertIds) =>
  apiFetch('/alerts/acknowledge', { method: 'POST', body: JSON.stringify({ alert_ids: alertIds }) });

export const evaluateAlerts = () => apiFetch('/alerts/evaluate', { method: 'POST', body: '{}' });

export const getRulesMeta = () => apiFetch('/alerts/rules/meta');

export const getAlertRules = ({ includeInactive = false } = {}) =>
  apiFetch(`/alerts/rules${includeInactive ? '?include_inactive=true' : ''}`);

export const createAlertRule = (data) =>
  apiFetch('/alerts/rules', { method: 'POST', body: JSON.stringify(data) });

export const updateAlertRule = (id, data) =>
  apiFetch(`/alerts/rules/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const setAlertRuleStatus = (id, isActive) =>
  apiFetch(`/alerts/rules/${id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });

export const getRecommendations = (status) =>
  apiFetch(`/alerts/recommendations${status ? `?status=${status}` : ''}`);

export const resolveRecommendation = (id, data) =>
  apiFetch(`/alerts/recommendations/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export const acceptRecommendation = (id, data = {}) =>
  apiFetch(`/alerts/recommendations/${id}/accept`, { method: 'POST', body: JSON.stringify(data) });

export const getAiStatus = () => apiFetch('/ai/status');
export const generateRecommendations = () => apiFetch('/ai/generate', { method: 'POST' });
