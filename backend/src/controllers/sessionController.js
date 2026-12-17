import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

export async function startSession(req, res, next) {
  try {
    const { sourceType = 'microphone', deviceInfo = 'Web Browser' } = req.body || {};
    const session = await dataStore.createSession({
      userId: req.user.id,
      sourceType,
      deviceInfo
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
      maxRiskScore: session.maxRiskScore || 0
    });

    return res.json({ session });
  } catch (err) {
    return next(err);
  }
}
