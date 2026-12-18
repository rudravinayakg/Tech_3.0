import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

export function getRiskTier(riskScore) {
  if (riskScore >= 85) return 'CRITICAL';
  if (riskScore >= 70) return 'HIGH';
  if (riskScore >= 30) return 'MEDIUM';
  return 'LOW';
}

export async function evaluateRiskAndCreateAlert({
  userId,
  incident,
  sessionId = null,
  analysis,
  previousMaxRiskScore = 0,
  evidence = [],
  confidenceScore = null,
  source = 'text_input',
  updated = false
}) {
  const score = Math.max(Number(analysis?.riskScore || 0), Number(incident?.riskScore || 0));
  const severityTier = getRiskTier(score);

  if (severityTier === 'LOW') {
    return null;
  }

  const categories =
    (incident?.detectedCategories?.length ? incident.detectedCategories : analysis?.detectedCategories) ||
    [];
  const labels = categories.map((c) => c.label).filter(Boolean);
  const isCritical = severityTier === 'CRITICAL';
  const isHighOrCritical = severityTier === 'HIGH' || isCritical;
  const escalated = isHighOrCritical && previousMaxRiskScore > 0 && previousMaxRiskScore < 70;

  const title = isHighOrCritical
    ? 'DANGER — POSSIBLE DIGITAL ARREST / FINANCIAL SCAM'
    : 'WARNING — SUSPICIOUS CONVERSATION DETECTED';

  // Privacy & Consent Rule: never auto-notify trusted contacts or share conversations silently.
  // Alerts may recommend confirmation, and actual contact dispatch happens only after POST /api/emergency/notify with userConfirmed: true.
  const autoNotifiedContacts = [];
  const requiresUserConfirmation = isCritical;
  const mergedEvidence = evidence?.length ? evidence : incident?.evidence || [];
  const transcriptExcerpt = String(analysis?.transcript || incident?.transcript || '').slice(0, 600);
  const explanation =
    analysis?.explanation ||
    analysis?.summary ||
    incident?.explanation ||
    incident?.summary ||
    '';
  const recommendedActions =
    (analysis?.recommendedActions?.length
      ? analysis.recommendedActions
      : incident?.recommendedActions) || [];

  const alert = await dataStore.createAlert({
    userId,
    incidentId: incident.id || incident._id,
    sessionId: sessionId || undefined,
    title,
    riskScore: score,
    riskLevel: isHighOrCritical ? 'High' : 'Medium',
    severityTier,
    detectedLabels: labels,
    detectedCategories: categories,
    confidenceScore,
    evidence: mergedEvidence,
    transcriptExcerpt,
    explanation,
    source,
    recommendedActions,
    escalated,
    autoNotifiedContacts
  });

  const timestamp = alert.createdAt || new Date().toISOString();
  const eventPayload = {
    alertId: String(alert.id || alert._id),
    incidentId: String(incident.id || incident._id),
    sessionId: sessionId ? String(sessionId) : null,
    title: alert.title,
    riskScore: alert.riskScore,
    riskLevel: alert.riskLevel,
    confidenceScore,
    severityTier,
    detectedLabels: labels,
    detectedCategories: categories,
    evidence: mergedEvidence,
    transcript: transcriptExcerpt,
    transcriptExcerpt,
    explanation,
    summary: analysis?.summary || incident?.summary || explanation,
    recommendedActions: alert.recommendedActions,
    escalated,
    updated,
    requiresUserConfirmation,
    autoNotifiedContacts,
    source,
    timestamp
  };

  emitToUser(userId, 'alert:created', eventPayload);
  emitToUser(userId, 'alert:triggered', eventPayload);

  if (escalated) {
    emitToUser(userId, 'alert:escalated', {
      ...eventPayload,
      previousMaxRiskScore
    });
  }

  return eventPayload;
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
