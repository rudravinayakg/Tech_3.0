import { io } from 'socket.io-client';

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
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

let socket = null;

export function connectSocket(userId) {
  if (socket) {
    socket.disconnect();
  }
  socket = io(SOCKET_URL, {
    auth: { userId },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnectionAttempts: 3,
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
