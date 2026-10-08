import { apiFetch } from '../../../lib/client';

export const getOverview = (days = 30) => apiFetch(`/dashboard/overview?days=${days}`);
