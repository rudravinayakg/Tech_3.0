import http from 'http';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';

dotenv.config();

const PORT = process.env.PORT || 5000;

async function startServer() {
  await connectDatabase();
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      methods: ['GET', 'POST', 'PATCH', 'DELETE']
    }
  });

  registerSocketHandlers(io);

  server.listen(PORT, () => {
    console.log(`[Backend] Coercion Shield server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Backend] Failed to start server:', err);
  process.exit(1);
});
