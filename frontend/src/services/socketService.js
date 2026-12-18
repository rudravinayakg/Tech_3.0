import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';

/**
 * Socket.IO Real-Time Communication Service
 *
 * Prepared for Member 2 (Backend) & Member 3 (AI/ML) events:
 * - 'live-transcript'    (and legacy 'transcript:update')
 * - 'risk-alert'         (and legacy 'risk:update' / 'alert:triggered')
 * - 'monitoring-status'
 * - 'incoming-call'
 * - 'spam-alert'
 * - 'caller-risk-update'
 */
function resolveSocketUrl() {
  const rawSocketUrl = (import.meta.env.VITE_SOCKET_URL || '').trim();
  if (rawSocketUrl) {
    const withScheme = /^https?:\/\//i.test(rawSocketUrl) ? rawSocketUrl : `https://${rawSocketUrl}`;
    return withScheme.replace(/\/+$/, '');
  }
  if (API_BASE_URL.startsWith('http')) {
    try {
      return new URL(API_BASE_URL).origin;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const SOCKET_URL = resolveSocketUrl();

let socket = null;

export function connectSocket(userId) {
  if (socket) {
    socket.disconnect();
  }
  const token = localStorage.getItem('dacs_token') || '';
  socket = io(SOCKET_URL, {
    auth: { userId, token },
    transports: ['polling', 'websocket'],
    autoConnect: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1500,
  });
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket;
}

export function emitMonitoringStatus(statusPayload) {
  if (socket?.connected) {
    socket.emit('monitoring-status', statusPayload);
  }
}
