import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

export function getRiskTier(riskScore) {
  if (riskScore >= 85) return 'CRITICAL';
  if (riskScore >= 65) return 'HIGH';
  if (riskScore >= 30) return 'MEDIUM';
  return 'LOW';
}

export async function evaluateRiskAndCreateAlert({
  userId,
  incident,
  sessionId = null,
  analysis,
  previousMaxRiskScore = 0
}) {
  const score = Number(analysis?.riskScore || 0);
  const severityTier = getRiskTier(score);

  if (severityTier === 'LOW') {
    return null;
  }

  const labels = (analysis.detectedCategories || []).map((c) => c.label);
  const isCritical = severityTier === 'CRITICAL';
  const isHighOrCritical = severityTier === 'HIGH' || isCritical;
  const escalated = isHighOrCritical && previousMaxRiskScore > 0 && previousMaxRiskScore < 65;

  const title = isCritical
    ? 'CRITICAL: ACTIVE DIGITAL ARREST / COERCION THREAT'
    : isHighOrCritical
    ? 'WARNING: POSSIBLE DIGITAL ARREST SCAM'
    : 'CAUTION: SUSPICIOUS COERCION PATTERN DETECTED';

  let autoNotifiedContacts = [];
  if (isCritical) {
    const contacts = await dataStore.listContacts(userId);
    autoNotifiedContacts = contacts.map((c) => {
      const prefs = c.notificationPreferences || { sms: true, push: true, call: false };
      const channels = [];
      if (prefs.sms) channels.push('sms');
      if (prefs.push) channels.push('push');
      if (prefs.call) channels.push('call');
      return {
        id: String(c.id || c._id),
        name: c.name,
        relation: c.relation,
        phone: c.phone,
        channels: channels.length ? channels : ['sms'],
        verified: Boolean(c.verified),
        notifiedAt: new Date().toISOString()
      };
    });
  }

  const alert = await dataStore.createAlert({
    userId,
    incidentId: incident.id || incident._id,
    sessionId: sessionId || undefined,
    title,
    riskScore: score,
    riskLevel: isHighOrCritical ? 'High' : 'Medium',
    severityTier,
    detectedLabels: labels,
    recommendedActions: analysis.recommendedActions || [],
    escalated,
    autoNotifiedContacts
  });

  const eventPayload = {
    alertId: String(alert.id || alert._id),
    incidentId: String(incident.id || incident._id),
    sessionId: sessionId ? String(sessionId) : null,
    title: alert.title,
    riskScore: alert.riskScore,
    riskLevel: alert.riskLevel,
    severityTier,
    detectedLabels: labels,
    recommendedActions: alert.recommendedActions,
    escalated,
    autoNotifiedContacts
  };

  emitToUser(userId, 'alert:created', eventPayload);
  emitToUser(userId, 'alert:triggered', eventPayload);

  if (escalated) {
    emitToUser(userId, 'alert:escalated', {
      ...eventPayload,
      previousMaxRiskScore
    });
  }

  if (autoNotifiedContacts.length > 0) {
    emitToUser(userId, 'emergency:contacts_notified', {
      trigger: 'critical_risk_auto_alert',
      alertId: String(alert.id || alert._id),
      notifiedContacts: autoNotifiedContacts,
      helpline: { number: '1930', portal: 'https://cybercrime.gov.in/' },
      notifiedAt: new Date().toISOString()
    });
  }

  return alert;
}

export async function getAlerts(req, res, next) {
  try {
    const alerts = await dataStore.listAlerts(req.user.id);
    return res.json({ alerts });
  } catch (err) {
    return next(err);
  }
}

export async function acknowledgeAlert(req, res, next) {
  try {
    const alert = await dataStore.acknowledgeAlert({
      alertId: req.params.id,
      userId: req.user.id
    });
    if (!alert) {
      return res.status(404).json({ error: 'Alert not found.' });
    }
    return res.json({ alert });
  } catch (err) {
    return next(err);
  }
}
