import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes.js';
import sessionRoutes from './routes/sessionRoutes.js';
import analysisRoutes from './routes/analysisRoutes.js';
import alertRoutes from './routes/alertRoutes.js';
import contactRoutes from './routes/contactRoutes.js';
import emergencyRoutes from './routes/emergencyRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { getMe, updatePreferences } from './controllers/authController.js';
import { requireAuth } from './middleware/authMiddleware.js';
import { errorHandler } from './middleware/errorMiddleware.js';
import { isUsingMemoryDb } from './config/db.js';
import { checkAiHealth } from './services/aiService.js';

export function createApp() {
  const app = express();

  const configuredOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const corsOrigin = (origin, callback) => {
    if (!origin) return callback(null, true);
    if (configuredOrigins.includes(origin)) return callback(null, true);
    if (
      process.env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)
    ) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  };

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: corsOrigin,
      credentials: true
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', async (_req, res) => {
    const dbConnected = isUsingMemoryDb() || mongoose.connection.readyState === 1;
    const ai = await checkAiHealth();
    res.json({
      status: 'ok',
      service: 'coercion-shield-backend',
      dbMode: isUsingMemoryDb() ? 'memory-fallback' : 'mongodb',
      dbConnected,
      aiServiceReachable: ai.reachable,
      whisperAvailable: ai.whisperAvailable
    });
  });

  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    if (!isUsingMemoryDb() && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        error: 'Database connection is unavailable. Please ensure MongoDB is running and try again.'
      });
    }
    return next();
  });

  app.use('/api/auth', authRoutes);
  app.get('/api/protection/status', requireAuth, getMe);
  app.post('/api/protection/toggle', requireAuth, updatePreferences);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/analysis', analysisRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/contacts', contactRoutes);
  app.use('/api/emergency', emergencyRoutes);
  app.use('/api/reports', reportRoutes);

  app.use(errorHandler);
  return app;
}
