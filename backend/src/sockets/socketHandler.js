import jwt from 'jsonwebtoken';
import { analyzeTextWithAI } from '../services/aiService.js';
import { dataStore } from '../services/dataStore.js';
import { getJwtSecret } from '../middleware/authMiddleware.js';
import { persistAndEmitAnalysis } from '../controllers/analysisController.js';
import { getRiskTier } from '../controllers/alertController.js';

let ioInstance = null;

function resolveSocketUserId(socket) {
  const rawToken = String(socket.handshake?.auth?.token || '').trim();
  if (rawToken) {
    try {
      const decoded = jwt.verify(rawToken, getJwtSecret());
      return { userId: String(decoded.id || ''), error: null };
    } catch {
      return { userId: null, error: 'Invalid or expired socket authentication token.' };
    }
  }

  const unverifiedUserId = socket.handshake?.auth?.userId || socket.handshake?.query?.userId;
  if (process.env.NODE_ENV === 'production') {
    return { userId: null, error: 'Socket authentication token required in production.' };
  }
  return { userId: unverifiedUserId ? String(unverifiedUserId) : null, error: null };
}

export function registerSocketHandlers(io) {
  ioInstance = io;

  io.on('connection', (socket) => {
    const { userId, error } = resolveSocketUserId(socket);
    if (error) {
      socket.emit('error:occurred', { code: 'UNAUTHORIZED', message: error });
      socket.disconnect(true);
      return;
    }
    if (userId) {
      socket.join(`user:${userId}`);
    }

    socket.on('session:join', ({ sessionId } = {}) => {
      if (sessionId) {
        socket.join(`session:${sessionId}`);
      }
    });

    socket.on('session:leave', ({ sessionId } = {}) => {
      if (sessionId) {
        socket.leave(`session:${sessionId}`);
      }
    });

    socket.on('analysis:start', ({ sessionId, sourceType = 'call' } = {}) => {
      if (sessionId) {
        socket.join(`session:${sessionId}`);
      }
      const payload = {
        sessionId: sessionId || null,
        sourceType,
        startedAt: new Date().toISOString()
      };
      if (userId) {
        io.to(`user:${userId}`).emit('analysis:start', payload);
      } else {
        socket.emit('analysis:start', payload);
      }
    });

    socket.on('analysis:update', async ({ sessionId, text, source = 'live_call', faceRiskScore, emblemRiskScore, faceReasons } = {}) => {
      try {
        if (!text || !String(text).trim()) {
          return;
        }
        const hasVisual =
          (faceRiskScore !== undefined && faceRiskScore !== null) ||
          (emblemRiskScore !== undefined && emblemRiskScore !== null);
        const faceContext = hasVisual ? { faceRiskScore, emblemRiskScore, faceReasons } : null;

        if (userId) {
          const userRecord = await dataStore.findUserById(userId);
          if (userRecord && !userRecord.protectionEnabled) {
            socket.emit('protection:paused', {
              message: 'Protection is OFF. Automatic live monitoring and incident capture are paused.'
            });
            return;
          }
          const analysis = await analyzeTextWithAI(String(text).trim(), source, faceContext);
          await persistAndEmitAnalysis({
            userId,
            sessionId,
            source,
            analysis
          });
          return;
        }

        const analysis = await analyzeTextWithAI(String(text).trim(), source, faceContext);
        const threatLabels = (analysis.detectedCategories || []).map((c) => c.label);
        const severityTier = getRiskTier(analysis.riskScore);
        const confidences = (analysis.detectedCategories || [])
          .map((c) => Number(c?.confidence || 0))
          .filter((n) => Number.isFinite(n) && n > 0);
        const confidenceScore = confidences.length ? Number(Math.max(...confidences).toFixed(2)) : null;
        const evidence = Array.from(
          new Set(
            (analysis.detectedCategories || []).flatMap((c) => c?.matchedPhrases || []).filter(Boolean)
          )
        );
        const timestamp = new Date().toISOString();
        const updatePayload = {
          sessionId: sessionId || null,
          incidentId: null,
          riskScore: analysis.riskScore,
          riskLevel: analysis.riskLevel,
          confidenceScore,
          evidence,
          explanation: analysis.explanation || analysis.summary || '',
          summary: analysis.summary || '',
          recommendedActions: analysis.recommendedActions || [],
          severityTier,
          threatLabels,
          detectedCategories: analysis.detectedCategories || [],
          transcript: analysis.transcript,
          source,
          timestamp
        };
        socket.emit('transcript:update', {
          sessionId: sessionId || null,
          text: analysis.transcript,
          source,
          timestamp
        });
        socket.emit('risk:update', updatePayload);
        socket.emit('analysis:update', updatePayload);
      } catch (err) {
        socket.emit('error:occurred', { code: 'SOCKET_ANALYSIS_ERROR', message: err.message });
      }
    });

    socket.on('analysis:end', ({ sessionId } = {}) => {
      const payload = {
        sessionId: sessionId || null,
        endedAt: new Date().toISOString()
      };
      if (userId) {
        io.to(`user:${userId}`).emit('analysis:end', payload);
      } else {
        socket.emit('analysis:end', payload);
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
    if (typeof ioInstance.to === 'function') {
      ioInstance.to(`user:${userId}`).emit(eventName, payload);
    }
  } else if (typeof ioInstance.emit === 'function') {
    ioInstance.emit(eventName, payload);
  }
}

export function emitToSession(sessionId, eventName, payload) {
  if (!ioInstance || !sessionId || typeof ioInstance.to !== 'function') return;
  ioInstance.to(`session:${sessionId}`).emit(eventName, payload);
}
