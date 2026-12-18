import bcrypt from 'bcryptjs';
import { dataStore } from '../services/dataStore.js';
import { signToken } from '../middleware/authMiddleware.js';
import { emitToUser } from '../sockets/socketHandler.js';

function sanitizeUser(user) {
  return {
    id: String(user.id || user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    protectionEnabled: Boolean(user.protectionEnabled),
    notificationsEnabled: user.notificationsEnabled !== false,
    saveTranscripts: user.saveTranscripts !== false
  };
}

export async function register(req, res, next) {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await dataStore.findUserByEmail(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await dataStore.createUser({ name, email, passwordHash, phone });
    const token = signToken(user);

    return res.status(201).json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required.' });
    }

    const user = await dataStore.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: sanitizeUser(user)
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const user = await dataStore.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User account not found.' });
    }
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    return next(err);
  }
}

export async function updatePreferences(req, res, next) {
  try {
    const { protectionEnabled, enabled, notificationsEnabled, saveTranscripts } = req.body || {};
    const updates = {};
    const nextProtection =
      typeof protectionEnabled === 'boolean'
        ? protectionEnabled
        : typeof enabled === 'boolean'
        ? enabled
        : undefined;

    if (typeof nextProtection === 'boolean') updates.protectionEnabled = nextProtection;
    if (typeof notificationsEnabled === 'boolean') updates.notificationsEnabled = notificationsEnabled;
    if (typeof saveTranscripts === 'boolean') updates.saveTranscripts = saveTranscripts;

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Provide protectionEnabled, notificationsEnabled, or saveTranscripts.' });
    }

    const updatedUser = await dataStore.updateUserPreferences(req.user.id, updates);
    if (!updatedUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    if (updates.protectionEnabled === false) {
      const stopped = await dataStore.stopAllActiveSessions(req.user.id);
      for (const session of stopped) {
        emitToUser(req.user.id, 'session:ended', {
          sessionId: String(session.id || session._id),
          endedAt: session.endedAt,
          maxRiskScore: session.maxRiskScore || 0,
          summaryReport: session.summaryReport || null
        });
      }
      emitToUser(req.user.id, 'monitoring-status', { active: false });
    } else if (updates.protectionEnabled === true) {
      emitToUser(req.user.id, 'monitoring-status', { active: true });
    }

    return res.json({
      user: sanitizeUser(updatedUser),
      protectionEnabled: Boolean(updatedUser.protectionEnabled)
    });
  } catch (err) {
    return next(err);
  }
}
