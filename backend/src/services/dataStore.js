import mongoose from 'mongoose';
import { isUsingMemoryDb } from '../config/db.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Incident } from '../models/Incident.js';
import { Alert } from '../models/Alert.js';
import { TrustedContact } from '../models/TrustedContact.js';
import { makeId, memoryStore } from '../models/memoryStore.js';

function isValidObjectId(id) {
  return Boolean(id && mongoose.Types.ObjectId.isValid(String(id)));
}

function normalizeDoc(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = obj.id || String(obj._id);
  return obj;
}

export const dataStore = {
  async findUserByEmail(email) {
    const clean = email.toLowerCase().trim();
    if (isUsingMemoryDb()) {
      return memoryStore.users.find((u) => u.email === clean) || null;
    }
    return normalizeDoc(await User.findOne({ email: clean }));
  },

  async findUserById(userId) {
    if (isUsingMemoryDb()) {
      return memoryStore.users.find((u) => String(u._id) === String(userId)) || null;
    }
    if (!isValidObjectId(userId)) return null;
    return normalizeDoc(await User.findById(userId));
  },

  async createUser({ name, email, passwordHash, phone }) {
    const clean = email.toLowerCase().trim();
    if (isUsingMemoryDb()) {
      const user = {
        _id: makeId(),
        name,
        email: clean,
        passwordHash,
        phone: phone || '',
        protectionEnabled: false,
        notificationsEnabled: true,
        saveTranscripts: true,
        createdAt: new Date().toISOString()
      };
      user.id = user._id;
      memoryStore.users.push(user);
      return user;
    }
    return normalizeDoc(await User.create({ name, email: clean, passwordHash, phone }));
  },

  async updateUserPreferences(userId, updates) {
    const allowed = {};
    if (typeof updates.protectionEnabled === 'boolean') allowed.protectionEnabled = updates.protectionEnabled;
    if (typeof updates.notificationsEnabled === 'boolean') allowed.notificationsEnabled = updates.notificationsEnabled;
    if (typeof updates.saveTranscripts === 'boolean') allowed.saveTranscripts = updates.saveTranscripts;

    if (isUsingMemoryDb()) {
      const user = memoryStore.users.find((u) => String(u._id) === String(userId));
      if (!user) return null;
      Object.assign(user, allowed);
      return user;
    }
    if (!isValidObjectId(userId)) return null;
    return normalizeDoc(await User.findByIdAndUpdate(userId, allowed, { new: true }));
  },

  async stopAllActiveSessions(userId) {
    if (isUsingMemoryDb()) {
      const active = memoryStore.sessions.filter(
        (s) => String(s.userId) === String(userId) && s.status === 'active'
      );
      const stopped = [];
      for (const s of active) {
        const res = await this.stopSession({ sessionId: s._id, userId });
        if (res) stopped.push(res);
      }
      return stopped;
    }
    const active = await Session.find({ userId, status: 'active' });
    const stopped = [];
    for (const s of active) {
      const res = await this.stopSession({ sessionId: String(s._id), userId });
      if (res) stopped.push(res);
    }
    return stopped;
  },

  async createSession({ userId, sourceType, deviceInfo }) {
    if (isUsingMemoryDb()) {
      const session = {
        _id: makeId(),
        userId,
        sourceType: sourceType || 'microphone',
        status: 'active',
        deviceInfo: deviceInfo || 'Web Browser',
        maxRiskScore: 0,
        transcriptHistory: [],
        timeline: [],
        summaryReport: null,
        startedAt: new Date().toISOString()
      };
      session.id = session._id;
      memoryStore.sessions.push(session);
      return session;
    }
    return normalizeDoc(await Session.create({ userId, sourceType, deviceInfo }));
  },

  async listSessions(userId) {
    if (isUsingMemoryDb()) {
      return memoryStore.sessions
        .filter((s) => String(s.userId) === String(userId))
        .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    }
    const list = await Session.find({ userId }).sort({ startedAt: -1 }).limit(50);
    return list.map(normalizeDoc);
  },

  async getSession({ sessionId, userId }) {
    if (isUsingMemoryDb()) {
      return (
        memoryStore.sessions.find(
          (s) => s._id === sessionId && String(s.userId) === String(userId)
        ) || null
      );
    }
    if (!isValidObjectId(sessionId)) return null;
    return normalizeDoc(await Session.findOne({ _id: sessionId, userId }));
  },

  async stopSession({ sessionId, userId }) {
    const buildSummary = (session, endedAt) => {
      const history = session.transcriptHistory || [];
      const scores = history.map((h) => Number(h.riskScore || 0));
      const maxScore = Math.max(session.maxRiskScore || 0, ...(scores.length ? scores : [0]));
      const avgScore = scores.length
        ? Math.round(scores.reduce((acc, s) => acc + s, 0) / scores.length)
        : 0;
      const peakRiskLevel =
        maxScore >= 85 ? 'Critical' : maxScore >= 65 ? 'High' : maxScore >= 30 ? 'Medium' : 'Low';
      const durationSeconds = Math.max(
        0,
        Math.round((new Date(endedAt).getTime() - new Date(session.startedAt).getTime()) / 1000)
      );
      return {
        sessionId: String(session.id || session._id),
        sourceType: session.sourceType,
        totalChunks: history.length,
        maxRiskScore: maxScore,
        averageRiskScore: avgScore,
        peakRiskLevel,
        durationSeconds,
        timelineCount: (session.timeline || []).length,
        endedAt
      };
    };

    if (isUsingMemoryDb()) {
      const session = memoryStore.sessions.find(
        (s) => s._id === sessionId && String(s.userId) === String(userId)
      );
      if (!session) return null;
      const endedAt = new Date().toISOString();
      session.status = 'stopped';
      session.endedAt = endedAt;
      session.summaryReport = buildSummary(session, endedAt);
      return session;
    }
    if (!isValidObjectId(sessionId)) return null;
    const session = await Session.findOne({ _id: sessionId, userId });
    if (!session) return null;
    const endedAt = new Date();
    session.status = 'stopped';
    session.endedAt = endedAt;
    session.summaryReport = buildSummary(session, endedAt.toISOString());
    await session.save();
    return normalizeDoc(session);
  },

  async appendSessionChunk({
    sessionId,
    userId,
    text,
    riskScore,
    riskLevel = 'Low',
    source = 'text',
    event = 'analysis',
    summary = ''
  }) {
    if (!sessionId) return null;
    if (isUsingMemoryDb()) {
      const session = memoryStore.sessions.find(
        (s) => s._id === sessionId && String(s.userId) === String(userId)
      );
      if (!session) return null;
      const now = new Date().toISOString();
      session.transcriptHistory.push({ text, riskScore, timestamp: now });
      session.timeline = session.timeline || [];
      session.timeline.push({ timestamp: now, riskScore, riskLevel, source, event, summary });
      session.maxRiskScore = Math.max(session.maxRiskScore || 0, riskScore);
      return session;
    }
    if (!isValidObjectId(sessionId)) return null;
    const session = await Session.findOne({ _id: sessionId, userId });
    if (!session) return null;
    const now = new Date();
    session.transcriptHistory.push({ text, riskScore, timestamp: now });
    session.timeline.push({ timestamp: now, riskScore, riskLevel, source, event, summary });
    session.maxRiskScore = Math.max(session.maxRiskScore || 0, riskScore);
    await session.save();
    return normalizeDoc(session);
  },

  async findRecentDuplicateIncident({ userId, contentHash, windowMs = 15000 }) {
    if (!contentHash) return null;
    const cutoff = Date.now() - windowMs;
    if (isUsingMemoryDb()) {
      return (
        memoryStore.incidents.find(
          (i) =>
            String(i.userId) === String(userId) &&
            i.contentHash === contentHash &&
            new Date(i.createdAt).getTime() >= cutoff
        ) || null
      );
    }
    const found = await Incident.findOne({
      userId,
      contentHash,
      createdAt: { $gte: new Date(cutoff) }
    }).sort({ createdAt: -1 });
    return normalizeDoc(found);
  },

  async createIncident(payload) {
    if (isUsingMemoryDb()) {
      const inc = {
        _id: makeId(),
        ...payload,
        preservedForReport: Boolean(payload.preservedForReport),
        status: payload.status || (payload.riskLevel === 'Low' ? 'safe' : 'flagged'),
        createdAt: new Date().toISOString()
      };
      inc.id = inc._id;
      memoryStore.incidents.unshift(inc);
      return inc;
    }
    const cleanPayload = { ...payload };
    if (cleanPayload.sessionId && !isValidObjectId(cleanPayload.sessionId)) {
      delete cleanPayload.sessionId;
    }
    return normalizeDoc(await Incident.create(cleanPayload));
  },

  async findActiveSessionIncident({ userId, sessionId }) {
    if (!sessionId) return null;
    if (isUsingMemoryDb()) {
      const matches = memoryStore.incidents.filter(
        (i) => String(i.userId) === String(userId) && String(i.sessionId || '') === String(sessionId)
      );
      return matches[0] || null;
    }
    if (!isValidObjectId(sessionId)) return null;
    const found = await Incident.findOne({ userId, sessionId }).sort({ createdAt: -1 });
    return normalizeDoc(found);
  },

  async mergeSessionIncident({ incidentId, userId, updates }) {
    if (isUsingMemoryDb()) {
      const inc = memoryStore.incidents.find(
        (i) => String(i._id) === String(incidentId) && String(i.userId) === String(userId)
      );
      if (!inc) return null;
      Object.assign(inc, updates);
      return inc;
    }
    if (!isValidObjectId(incidentId)) return null;
    const updated = await Incident.findOneAndUpdate(
      { _id: incidentId, userId },
      updates,
      { new: true }
    );
    return normalizeDoc(updated);
  },

  async getIncidentById({ incidentId, userId }) {
    if (isUsingMemoryDb()) {
      return (
        memoryStore.incidents.find(
          (i) => String(i._id) === String(incidentId) && String(i.userId) === String(userId)
        ) || null
      );
    }
    if (!isValidObjectId(incidentId)) return null;
    return normalizeDoc(await Incident.findOne({ _id: incidentId, userId }));
  },

  async listIncidents(userId, { riskLevel } = {}) {
    if (isUsingMemoryDb()) {
      return memoryStore.incidents.filter((i) => {
        if (String(i.userId) !== String(userId)) return false;
        if (riskLevel && String(i.riskLevel).toLowerCase() !== String(riskLevel).toLowerCase()) {
          return false;
        }
        return true;
      });
    }
    const query = { userId };
    if (riskLevel && ['Low', 'Medium', 'High'].includes(riskLevel)) {
      query.riskLevel = riskLevel;
    }
    const list = await Incident.find(query).sort({ createdAt: -1 }).limit(200);
    return list.map(normalizeDoc);
  },

  async updateIncidentReport({ incidentId, userId, callerInfo, platform, notes, status }) {
    if (isUsingMemoryDb()) {
      const inc = memoryStore.incidents.find(
        (i) => String(i._id) === String(incidentId) && String(i.userId) === String(userId)
      );
      if (!inc) return null;
      if (callerInfo !== undefined) inc.callerInfo = callerInfo || inc.callerInfo;
      if (platform !== undefined) inc.platform = platform || inc.platform;
      if (notes !== undefined) inc.notes = notes || inc.notes;
      if (status !== undefined) inc.status = status;
      inc.preservedForReport = true;
      return inc;
    }
    if (!isValidObjectId(incidentId)) return null;
    const updates = { preservedForReport: true };
    if (callerInfo !== undefined) updates.callerInfo = callerInfo;
    if (platform !== undefined) updates.platform = platform;
    if (notes !== undefined) updates.notes = notes;
    if (status !== undefined) updates.status = status;
    const updated = await Incident.findOneAndUpdate(
      { _id: incidentId, userId },
      updates,
      { new: true }
    );
    return normalizeDoc(updated);
  },

  async createAlert(payload) {
    if (isUsingMemoryDb()) {
      const alert = {
        _id: makeId(),
        ...payload,
        acknowledged: false,
        escalated: Boolean(payload.escalated),
        createdAt: new Date().toISOString()
      };
      alert.id = alert._id;
      memoryStore.alerts.unshift(alert);
      return alert;
    }
    const cleanPayload = { ...payload };
    if (cleanPayload.sessionId && !isValidObjectId(cleanPayload.sessionId)) {
      delete cleanPayload.sessionId;
    }
    return normalizeDoc(await Alert.create(cleanPayload));
  },

  async listAlerts(userId) {
    if (isUsingMemoryDb()) {
      return memoryStore.alerts.filter((a) => String(a.userId) === String(userId));
    }
    const list = await Alert.find({ userId }).sort({ createdAt: -1 }).limit(100);
    return list.map(normalizeDoc);
  },

  async acknowledgeAlert({ alertId, userId }) {
    if (isUsingMemoryDb()) {
      const alert = memoryStore.alerts.find(
        (a) => a._id === alertId && String(a.userId) === String(userId)
      );
      if (!alert) return null;
      alert.acknowledged = true;
      return alert;
    }
    if (!isValidObjectId(alertId)) return null;
    return normalizeDoc(
      await Alert.findOneAndUpdate({ _id: alertId, userId }, { acknowledged: true }, { new: true })
    );
  },

  async listContacts(userId) {
    if (isUsingMemoryDb()) {
      return memoryStore.contacts.filter((c) => String(c.userId) === String(userId));
    }
    const list = await TrustedContact.find({ userId }).sort({ createdAt: -1 });
    return list.map(normalizeDoc);
  },

  async createContact({ userId, name, relation, phone, email, notificationPreferences }) {
    const prefs = {
      sms: notificationPreferences?.sms ?? true,
      push: notificationPreferences?.push ?? true,
      call: notificationPreferences?.call ?? false
    };
    if (isUsingMemoryDb()) {
      const contact = {
        _id: makeId(),
        userId,
        name,
        relation,
        phone,
        email: email || '',
        verified: false,
        verificationOtp: '',
        verificationToken: '',
        verifiedAt: null,
        notificationPreferences: prefs,
        createdAt: new Date().toISOString()
      };
      contact.id = contact._id;
      memoryStore.contacts.push(contact);
      return contact;
    }
    return normalizeDoc(
      await TrustedContact.create({
        userId,
        name,
        relation,
        phone,
        email,
        notificationPreferences: prefs
      })
    );
  },

  async findContact({ contactId, userId }) {
    if (isUsingMemoryDb()) {
      return (
        memoryStore.contacts.find(
          (c) => c._id === contactId && String(c.userId) === String(userId)
        ) || null
      );
    }
    if (!isValidObjectId(contactId)) return null;
    return normalizeDoc(await TrustedContact.findOne({ _id: contactId, userId }));
  },

  async updateContact({ contactId, userId, updates }) {
    if (isUsingMemoryDb()) {
      const contact = memoryStore.contacts.find(
        (c) => c._id === contactId && String(c.userId) === String(userId)
      );
      if (!contact) return null;
      Object.assign(contact, updates);
      return contact;
    }
    if (!isValidObjectId(contactId)) return null;
    return normalizeDoc(
      await TrustedContact.findOneAndUpdate({ _id: contactId, userId }, updates, { new: true })
    );
  },

  async deleteContact({ contactId, userId }) {
    if (isUsingMemoryDb()) {
      const idx = memoryStore.contacts.findIndex(
        (c) => c._id === contactId && String(c.userId) === String(userId)
      );
      if (idx === -1) return false;
      memoryStore.contacts.splice(idx, 1);
      return true;
    }
    if (!isValidObjectId(contactId)) return false;
    const res = await TrustedContact.deleteOne({ _id: contactId, userId });
    return res.deletedCount > 0;
  }
};
