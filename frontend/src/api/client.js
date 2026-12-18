const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const TOKEN_KEY = 'stockflow_token';

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function buildUrl(path, params) {
  const url = `${API_BASE}/api/v1${path}`;
  if (!params) return url;
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.append(key, String(value));
  });
  const query = search.toString();
  return query ? `${url}?${query}` : url;
}

function extractMessage(data, fallback) {
  if (!data) return fallback;
  const { detail } = data;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const message = item?.msg || 'Invalid value';
        return String(message).replace(/^Value error,\s*/i, '');
      })
      .join(' ');
  }
  return fallback;
}

async function request(path, { method = 'GET', body, params, signal } = {}) {
  const headers = { Accept: 'application/json' };
  const token = localStorage.getItem(TOKEN_KEY);
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(buildUrl(path, params), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Unable to reach the server. Check that the backend is running.', 0);
  }

  if (response.status === 204) return null;

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      window.dispatchEvent(new Event('auth:unauthorized'));
    }
    const fallback = response.status >= 500 ? 'Server error. Please try again.' : 'Request failed.';
    throw new ApiError(extractMessage(data, fallback), response.status, data);
  }
  return data;
}

export const api = {
  auth: {
    login: (username, password) =>
      request('/auth/login', { method: 'POST', body: { username, password } }),
    me: () => request('/auth/me'),
  },
  categories: {
    list: () => request('/categories'),
    create: (payload) => request('/categories', { method: 'POST', body: payload }),
    update: (id, payload) => request(`/categories/${id}`, { method: 'PUT', body: payload }),
    remove: (id) => request(`/categories/${id}`, { method: 'DELETE' }),
  },
  suppliers: {
    list: () => request('/suppliers'),
    create: (payload) => request('/suppliers', { method: 'POST', body: payload }),
    update: (id, payload) => request(`/suppliers/${id}`, { method: 'PUT', body: payload }),
    remove: (id) => request(`/suppliers/${id}`, { method: 'DELETE' }),
  },
  products: {
    list: (params) => request('/products', { params }),
    options: () => request('/products/options'),
    create: (payload) => request('/products', { method: 'POST', body: payload }),
    update: (id, payload) => request(`/products/${id}`, { method: 'PUT', body: payload }),
    remove: (id) => request(`/products/${id}`, { method: 'DELETE' }),
  },
  stock: {
    stockIn: (payload) => request('/stock/in', { method: 'POST', body: payload }),
    stockOut: (payload) => request('/stock/out', { method: 'POST', body: payload }),
    lowStock: () => request('/stock/low-stock'),
  },
  transactions: {
    list: (params) => request('/transactions', { params }),
  },
  dashboard: {
    summary: () => request('/dashboard/summary'),
  },
  reports: {
    overview: (days) => request('/reports/overview', { params: { days } }),
  },
};

export default api;
