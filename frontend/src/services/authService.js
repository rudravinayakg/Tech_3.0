import apiClient from './api';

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
  try {
    const { data } = await apiClient.post('/auth/login', { email, password });
    return { ...data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    // Demo fallback when backend is not running
    const nameFromEmail = email.split('@')[0].replace(/[._-]/g, ' ');
    const displayName =
      nameFromEmail.charAt(0).toUpperCase() + nameFromEmail.slice(1) || 'Citizen User';
    return {
      token: `demo-token-${Date.now()}`,
      user: {
        id: 'demo-user-1',
        name: displayName,
        email,
        role: 'Citizen',
      },
      isDemo: true,
    };
  }
}

export async function registerUser({ name, email, password, phone }) {
  try {
    const { data } = await apiClient.post('/auth/register', {
      name,
      email,
      password,
      phone,
    });
    return { ...data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return {
      token: `demo-token-${Date.now()}`,
      user: {
        id: `demo-user-${Date.now()}`,
        name: name.trim(),
        email: email.trim(),
        phone: phone?.trim() || '',
        role: 'Citizen',
      },
      isDemo: true,
    };
  }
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
