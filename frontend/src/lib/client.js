const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

const handleSessionErrors = (status, data, endpoint) => {
  if (status === 401 && endpoint !== '/auth/login' && localStorage.getItem('token')) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    if (window.location.pathname !== '/login') window.location.assign('/login');
  } else if (status === 403 && data.code === 'PASSWORD_CHANGE_REQUIRED' && window.location.pathname !== '/account') {
    window.location.assign('/account?force=1');
  }
};

export const apiFetch = async (endpoint, options = {}) => {
  const token = localStorage.getItem('token');

  const res = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    handleSessionErrors(res.status, data, endpoint);
    throw new Error(data.error || 'Error de conexión con el servidor');
  }
  return data;
};

export const downloadFile = async (endpoint, fallbackName = 'descarga') => {
  const token = localStorage.getItem('token');
  const res = await fetch(`${API_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'No se pudo descargar el archivo');
  }
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
