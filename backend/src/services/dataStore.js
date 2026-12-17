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
        createdAt: new Date().toISOString()
      };
      user.id = user._id;
      memoryStore.users.push(user);
      return user;
    }
    return normalizeDoc(await User.create({ name, email: clean, passwordHash, phone }));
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
        startedAt: new Date().toISOString()
      };
      session.id = session._id;
      memoryStore.sessions.push(session);
      return session;
    }
    return normalizeDoc(await Session.create({ userId, sourceType, deviceInfo }));
  },

  async stopSession({ sessionId, userId }) {
    if (isUsingMemoryDb()) {
      const session = memoryStore.sessions.find(
        (s) => s._id === sessionId && String(s.userId) === String(userId)
      );
      if (!session) return null;
      session.status = 'stopped';
      session.endedAt = new Date().toISOString();
      return session;
    }
    if (!isValidObjectId(sessionId)) return null;
    const updated = await Session.findOneAndUpdate(
      { _id: sessionId, userId },
      { status: 'stopped', endedAt: new Date() },
      { new: true }
    );
    return normalizeDoc(updated);
  },

  async appendSessionChunk({ sessionId, userId, text, riskScore }) {
    if (!sessionId) return null;
    if (isUsingMemoryDb()) {
      const session = memoryStore.sessions.find(
        (s) => s._id === sessionId && String(s.userId) === String(userId)
      );
      if (!session) return null;
      session.transcriptHistory.push({ text, riskScore, timestamp: new Date().toISOString() });
      session.maxRiskScore = Math.max(session.maxRiskScore || 0, riskScore);
      return session;
    }
    if (!isValidObjectId(sessionId)) return null;
    const session = await Session.findOne({ _id: sessionId, userId });
    if (!session) return null;
    session.transcriptHistory.push({ text, riskScore, timestamp: new Date() });
    session.maxRiskScore = Math.max(session.maxRiskScore || 0, riskScore);
    await session.save();
    return normalizeDoc(session);
  },

  async createIncident(payload) {
    if (isUsingMemoryDb()) {
      const inc = {
        _id: makeId(),
        ...payload,
        preservedForReport: Boolean(payload.preservedForReport),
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

  async listIncidents(userId) {
    if (isUsingMemoryDb()) {
      return memoryStore.incidents.filter((i) => String(i.userId) === String(userId));
    }
    const list = await Incident.find({ userId }).sort({ createdAt: -1 }).limit(100);
    return list.map(normalizeDoc);
  },

  async updateIncidentReport({ incidentId, userId, callerInfo, platform, notes }) {
    if (isUsingMemoryDb()) {
      const inc = memoryStore.incidents.find(
        (i) => i._id === incidentId && String(i.userId) === String(userId)
      );
      if (!inc) return null;
      inc.callerInfo = callerInfo || inc.callerInfo;
      inc.platform = platform || inc.platform;
      inc.notes = notes || inc.notes;
      inc.preservedForReport = true;
      return inc;
    }
    if (!isValidObjectId(incidentId)) return null;
    const updated = await Incident.findOneAndUpdate(
      { _id: incidentId, userId },
      { callerInfo, platform, notes, preservedForReport: true },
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
        createdAt: new Date().toISOString()
      };
      alert.id = alert._id;
      memoryStore.alerts.unshift(alert);
      return alert;
    }
    return normalizeDoc(await Alert.create(payload));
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

  async createContact({ userId, name, relation, phone, email }) {
    if (isUsingMemoryDb()) {
      const contact = {
        _id: makeId(),
        userId,
        name,
        relation,
        phone,
        email: email || '',
        createdAt: new Date().toISOString()
      };
      contact.id = contact._id;
      memoryStore.contacts.push(contact);
      return contact;
    }
    return normalizeDoc(await TrustedContact.create({ userId, name, relation, phone, email }));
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
