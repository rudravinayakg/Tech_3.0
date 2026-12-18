import axios from 'axios';

/**
 * Central Axios HTTP client for Digital Arrest & Coercion Shield.
 *
 * Configuration:
 * - Set VITE_API_BASE_URL in .env (e.g. http://localhost:5000/api) for direct backend calls.
 * - Leave blank (or use '/api') in local dev to route through Vite's /api proxy.
 *
 * Note for Member 2 (Backend Developer):
 * Proposed REST endpoints are documented in each service module under src/services/.
 */
export function resolveApiBaseUrl(rawValue = '') {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '/api';

  // If a domain was configured without protocol (e.g. my-api.onrender.com), default to https://
  const withScheme =
    !trimmed.startsWith('/') && !/^https?:\/\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  const withoutTrailingSlash = withScheme.replace(/\/+$/, '');
  if (withoutTrailingSlash.startsWith('/')) {
    return withoutTrailingSlash;
  }

  try {
    const parsed = new URL(withoutTrailingSlash);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/api';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return withoutTrailingSlash;
  }
}

const rawBase = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '';
export const API_BASE_URL = resolveApiBaseUrl(rawBase);

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach Bearer token from localStorage and let the browser set multipart boundaries for FormData
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('dacs_token');
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (typeof config.headers?.delete === 'function') {
      config.headers.delete('Content-Type');
    } else if (config.headers) {
      delete config.headers['Content-Type'];
    }
  }
  return config;
});

// Normalize errors and handle 401 globally
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && unauthorizedHandler && !url.includes('/auth/')) {
      unauthorizedHandler();
    }
    const isStatic405 = status === 405 && !API_BASE_URL.startsWith('http');
    const message = isStatic405
      ? 'Production API URL is not configured (HTTP 405 from static hosting). Set VITE_API_BASE_URL to your deployed backend /api URL in Vercel and redeploy.'
      : error.response?.data?.error ||
        error.response?.data?.detail ||
        error.response?.data?.message ||
        (error.code === 'ECONNABORTED' || !error.response
          ? 'Unable to reach the backend server. Please verify the service is running and check your network.'
          : `Request failed (${status})`);
    const normalized = new Error(message);
    normalized.status = status;
    normalized.isNetworkError = !error.response;
    return Promise.reject(normalized);
  }
);

export default apiClient;
