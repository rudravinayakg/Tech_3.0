import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

export async function listSessions(req, res, next) {
  try {
    const sessions = await dataStore.listSessions(req.user.id);
    return res.json({ sessions });
  } catch (err) {
    return next(err);
  }
}

export async function getSessionById(req, res, next) {
  try {
    const session = await dataStore.getSession({
      sessionId: req.params.id,
      userId: req.user.id
    });
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    return res.json({
      session,
      timeline: session.timeline || [],
      summaryReport: session.summaryReport || null
    });
  } catch (err) {
    return next(err);
  }
}

export async function startSession(req, res, next) {
  try {
    const { sourceType = 'microphone', deviceInfo = 'Web Browser' } = req.body || {};
    const session = await dataStore.createSession({
      userId: req.user.id,
      sourceType,
      deviceInfo
    });

    emitToUser(req.user.id, 'session:created', {
      sessionId: String(session.id || session._id),
      sourceType: session.sourceType,
      deviceInfo: session.deviceInfo,
      startedAt: session.startedAt
    });

    return res.status(201).json({ session });
  } catch (err) {
    return next(err);
  }
}

export async function stopSession(req, res, next) {
  try {
    const { sessionId } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required.' });
    }
    const session = await dataStore.stopSession({ sessionId, userId: req.user.id });
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    emitToUser(req.user.id, 'session:ended', {
      sessionId: String(session.id || session._id),
      endedAt: session.endedAt,
      maxRiskScore: session.maxRiskScore || 0,
      summaryReport: session.summaryReport || null
    });

    return res.json({
      session,
      summaryReport: session.summaryReport || null
    });
  } catch (err) {
    return next(err);
  }
}
