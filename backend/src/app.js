import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/authRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';
import analysisRoutes from './routes/analysisRoutes.js';
import alertRoutes from './routes/alertRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import emergencyRoutes from './routes/emergencyRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { errorHandler } from './middleware/errorMiddleware.js';
import { isUsingMemoryDb } from './config/db.js';

export function createApp() {
  const app = express();

  const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'coercion-shield-backend',
      dbMode: isUsingMemoryDb() ? 'memory-fallback' : 'mongodb'
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/contacts', contactRoutes);
  app.use('/api/emergency', emergencyRoutes);
  app.use('/api/reports', reportRoutes);

  app.use(errorHandler);
  return app;
}
