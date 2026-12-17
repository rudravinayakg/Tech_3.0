const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

function getHeaders(token, isJson = true) {
  const headers = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, options);
  } catch {
    throw new Error('Cannot reach backend server. Ensure the Node.js backend is running on port 5000.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && unauthorizedHandler && !path.startsWith('/api/auth/')) {
      unauthorizedHandler();
    }
    const err = new Error(data.error || data.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    }),
  login: (payload) =>
    request('/api/auth/login', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    }),
  startSession: (token, payload) =>
    request('/api/sessions/start', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(payload)
    }),
  stopSession: (token, sessionId) =>
    request('/api/sessions/stop', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify({ sessionId })
    }),
  analyzeText: (token, payload) =>
    request('/api/analysis/text', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(payload)
    }),
  analyzeAudio: (token, file, { sessionId, fallbackTranscript, source = 'audio_upload' } = {}) => {
    const form = new FormData();
    form.append('audio', file);
    if (sessionId) form.append('sessionId', sessionId);
    if (fallbackTranscript) form.append('fallbackTranscript', fallbackTranscript);
    form.append('source', source);
    return request('/api/analysis/audio', {
      method: 'POST',
      headers: getHeaders(token, false),
      body: form
    });
  },
  getAlerts: (token) =>
    request('/api/alerts', {
      headers: getHeaders(token)
    }),
  acknowledgeAlert: (token, id) =>
    request(`/api/alerts/${id}/acknowledge`, {
      method: 'PATCH',
      headers: getHeaders(token)
    }),
  getContacts: (token) =>
    request('/api/contacts', {
      headers: getHeaders(token)
    }),
  addContact: (token, payload) =>
    request('/api/contacts', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(payload)
    }),
  deleteContact: (token, id) =>
    request(`/api/contacts/${id}`, {
      method: 'DELETE',
      headers: getHeaders(token)
    }),
  notifyEmergency: (token, payload) =>
    request('/api/emergency/notify', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(payload)
    }),
  getIncidents: (token) =>
    request('/api/reports', {
      headers: getHeaders(token)
    }),
  createReport: (token, payload) =>
    request('/api/reports', {
      method: 'POST',
      headers: getHeaders(token),
      body: JSON.stringify(payload)
    })
};
