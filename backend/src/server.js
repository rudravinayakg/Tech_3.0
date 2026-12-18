import http from 'http';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { buildCorsOriginChecker, createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { getJwtSecret } from './middleware/authMiddleware.js';
import { registerSocketHandlers } from './sockets/socketHandler.js';

dotenv.config();

const PORT = process.env.PORT || 5000;

async function startServer() {
  getJwtSecret();
  await connectDatabase();
  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: buildCorsOriginChecker(),
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      credentials: true
    }
  });

  registerSocketHandlers(io);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Backend] Coercion Shield server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[Backend] Failed to start server:', err);
  process.exit(1);
});
