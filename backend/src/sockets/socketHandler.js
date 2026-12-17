let ioInstance = null;

export function registerSocketHandlers(io) {
  ioInstance = io;

  io.on('connection', (socket) => {
    const userId = socket.handshake.auth?.userId || socket.handshake.query?.userId;
    if (userId) {
      socket.join(`user:${userId}`);
    }

    socket.on('session:join', ({ sessionId }) => {
      if (sessionId) {
        socket.join(`session:${sessionId}`);
      }
    });

    socket.on('session:leave', ({ sessionId }) => {
      if (sessionId) {
        socket.leave(`session:${sessionId}`);
      }
    });

    socket.on('error', (err) => {
      socket.emit('error:occurred', { code: 'SOCKET_ERROR', message: err.message });
    });
  });
}

export function emitToUser(userId, eventName, payload) {
  if (!ioInstance) return;
  if (userId) {
    ioInstance.to(`user:${userId}`).emit(eventName, payload);
  } else {
    ioInstance.emit(eventName, payload);
  }
}
