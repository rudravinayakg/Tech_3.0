import apiClient from './api';

export const IS_DEMO_DEPLOYMENT = import.meta.env.VITE_DEMO_MODE === 'true';

/**
 * Authentication Service
 *
 * Proposed Backend Endpoints (Member 2 - Node.js/Express):
 * - POST /auth/login    -> { email, password } => { token, user }
 * - POST /auth/register -> { name, email, password, phone } => { token, user }
 *
 * Falls back to local demo authentication when the backend server is offline,
 * so the hackathon prototype works seamlessly standalone.
 */

export async function loginUser({ email, password }) {
  const { data } = await apiClient.post('/auth/login', { email, password });
  return { ...data, isDemo: false };
}

export async function registerUser({ name, email, password, phone }) {
  const { data } = await apiClient.post('/auth/register', {
    name,
    email,
    password,
    phone,
  });
  return { ...data, isDemo: false };
}

export async function fetchCurrentUser() {
  const { data } = await apiClient.get('/auth/me');
  return data.user;
}

export async function updateUserPreferences(preferences) {
  const { data } = await apiClient.patch('/auth/preferences', preferences);
  return data;
}

export async function fetchSystemHealth() {
  const { data } = await apiClient.get('/health', { timeout: 3000 });
  return data;
}

export function createDemoSession() {
  return {
    token: `demo-token-${Date.now()}`,
    user: {
      id: 'demo-citizen-01',
      name: 'Aarav Sharma (Demo)',
      email: 'aarav.demo@shield.in',
      phone: '+91 98765 43210',
      role: 'Citizen',
    },
    isDemo: true,
  };
}
