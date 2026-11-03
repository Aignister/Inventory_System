import { apiFetch } from '../../../lib/client';

const toQuery = (params = {}) => {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  ).toString();
  return query ? `?${query}` : '';
};

export const getMlStatus = () => apiFetch('/ml/status');
export const getMlRuns = (limit = 20) => apiFetch(`/ml/runs?limit=${limit}`);
export const getInsights = (params = {}) => apiFetch(`/ml/insights${toQuery(params)}`);
export const getForecast = (itemType, id) => apiFetch(`/ml/forecast/${itemType}/${id}`);
export const retrainModel = () => apiFetch('/ml/retrain', { method: 'POST' });
