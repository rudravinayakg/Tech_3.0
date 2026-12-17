import crypto from 'crypto';

// Lightweight in-memory store used only when MongoDB is unavailable and ALLOW_IN_MEMORY_DB=true
const store = {
  users: [],
  sessions: [],
  incidents: [],
  alerts: [],
  contacts: [],
  reports: []
};

export function makeId() {
  return crypto.randomBytes(12).toString('hex');
}

export const memoryStore = store;

export function resetMemoryStore() {
  store.users = [];
  store.sessions = [];
  store.incidents = [];
  store.alerts = [];
  store.contacts = [];
  store.reports = [];
}
