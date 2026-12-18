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
import { createRateLimiter } from './middleware/rateLimitMiddleware.js';
import { isUsingMemoryDb } from './config/db.js';
import { checkAiHealth } from './services/aiService.js';

export function buildCorsOriginChecker() {
  const configuredOrigins = (
    process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'
  )
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return (origin, callback) => {
    if (!origin) return callback(null, true);
    const cleanOrigin = origin.replace(/\/+$/, '');
    if (configuredOrigins.includes(cleanOrigin)) return callback(null, true);
    if (
      process.env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(
        cleanOrigin
      )
    ) {
      return callback(null, true);
    }
    const corsErr = new Error(`Origin ${origin} not allowed by CORS`);
    corsErr.status = 403;
    return callback(corsErr);
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const corsOptions = {
    origin: buildCorsOriginChecker(),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
  };

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(express.json({ limit: '2mb' }));

  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    message: 'Too many authentication attempts. Please wait a minute and retry.'
  });
  const analysisRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 90,
    message: 'Analysis rate limit reached. Please wait a few seconds before retrying.'
  });

  app.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'coercion-shield-backend',
      healthUrl: '/api/health'
    });
  });

  app.get('/api/health', async (_req, res) => {
    const mongoConnected = mongoose.connection.readyState === 1;
    const storageReady = isUsingMemoryDb() || mongoConnected;
    const ai = await checkAiHealth();
    res.json({
      status: 'ok',
      service: 'coercion-shield-backend',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      dbMode: isUsingMemoryDb() ? 'memory-fallback' : 'mongodb',
      dbConnected: mongoConnected,
      storageReady,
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

  app.use('/api/auth', authRateLimiter, authRoutes);
  app.get('/api/protection/status', requireAuth, getMe);
  app.post('/api/protection/toggle', requireAuth, updatePreferences);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/analysis', analysisRateLimiter, analysisRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/contacts', contactRoutes);
  app.use('/api/emergency', emergencyRoutes);
  app.use('/api/reports', reportRoutes);

  app.use(errorHandler);
  return app;
}
