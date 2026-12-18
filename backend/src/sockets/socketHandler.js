import { analyzeTextWithAI } from '../services/aiService.js';
import { dataStore } from '../services/dataStore.js';
import { evaluateRiskAndCreateAlert, getRiskTier } from '../controllers/alertController.js';

let ioInstance = null;

export function registerSocketHandlers(io) {
  ioInstance = io;

  io.on('connection', (socket) => {
    const userId = socket.handshake.auth?.userId || socket.handshake.query?.userId;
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
        const analysis = await analyzeTextWithAI(String(text).trim(), source, faceContext);
        const threatLabels = (analysis.detectedCategories || []).map((c) => c.label);
        const severityTier = getRiskTier(analysis.riskScore);
        const timestamp = new Date().toISOString();

        let incidentId = null;
        let previousMaxRiskScore = 0;

        if (userId) {
          if (sessionId) {
            const existingSession = await dataStore.getSession({ sessionId, userId });
            previousMaxRiskScore = existingSession?.maxRiskScore || 0;
          }

          const incident = await dataStore.createIncident({
            userId,
            sessionId: sessionId || undefined,
            source,
            transcript: analysis.transcript,
            riskScore: analysis.riskScore,
            riskLevel: analysis.riskLevel,
            detectedCategories: analysis.detectedCategories || [],
            recommendedActions: analysis.recommendedActions || []
          });
          incidentId = String(incident.id || incident._id);

          if (sessionId) {
            await dataStore.appendSessionChunk({
              sessionId,
              userId,
              text: analysis.transcript,
              riskScore: analysis.riskScore,
              riskLevel: analysis.riskLevel,
              source,
              event: 'analysis:update',
              summary: analysis.summary || ''
            });
          }

          await evaluateRiskAndCreateAlert({
            userId,
            incident,
            sessionId,
            analysis,
            previousMaxRiskScore
          });
        }

        const updatePayload = {
          sessionId: sessionId || null,
          incidentId,
          riskScore: analysis.riskScore,
          riskLevel: analysis.riskLevel,
          severityTier,
          threatLabels,
          detectedCategories: analysis.detectedCategories || [],
          transcript: analysis.transcript,
          analysis,
          timestamp
        };

        const target = userId ? io.to(`user:${userId}`) : socket;
        target.emit('transcript:update', {
          sessionId: sessionId || null,
          text: analysis.transcript,
          source,
          timestamp
        });
        target.emit('risk:update', updatePayload);
        target.emit('analysis:update', updatePayload);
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
    ioInstance.to(`user:${userId}`).emit(eventName, payload);
  } else {
    ioInstance.emit(eventName, payload);
  }
}

export function emitToSession(sessionId, eventName, payload) {
  if (!ioInstance || !sessionId) return;
  ioInstance.to(`session:${sessionId}`).emit(eventName, payload);
}
