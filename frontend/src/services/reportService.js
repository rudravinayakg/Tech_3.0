import apiClient from './api';

/**
 * Incident & Cybercrime Report Service
 *
 * Proposed Backend Endpoints (Member 2):
 * - GET  /reports -> { incidents: [...] }
 * - POST /reports -> { incidentId, platform, notes } => { report }
 */

const LOCAL_INCIDENTS_KEY = 'dacs_demo_incidents';

export function readLocalIncidents() {
  try {
    const raw = localStorage.getItem(LOCAL_INCIDENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalIncident(incident) {
  const list = readLocalIncidents();
  const updated = [incident, ...list].slice(0, 50);
  localStorage.setItem(LOCAL_INCIDENTS_KEY, JSON.stringify(updated));
  return updated;
}

export async function getIncidents(riskLevel = '') {
  const isOfflineDemo = localStorage.getItem('dacs_demo') === 'true';
  if (isOfflineDemo) {
    return { incidents: readLocalIncidents(), isDemo: true };
  }
  const params = riskLevel && riskLevel !== 'All' ? { riskLevel } : undefined;
  const { data } = await apiClient.get('/reports', { params });
  return { incidents: data.incidents || [], isDemo: false };
}

export async function getIncidentById(incidentId) {
  const { data } = await apiClient.get(`/reports/${incidentId}`);
  return data.incident;
}

export async function updateIncidentStatus(incidentId, payload) {
  const { data } = await apiClient.patch(`/reports/${incidentId}`, payload);
  return data.incident;
}

export async function downloadIncidentPdfFile(incidentId) {
  const response = await apiClient.get(`/reports/${incidentId}/pdf`, {
    responseType: 'blob',
    timeout: 15000,
  });
  return response.data;
}

export async function createIncidentReport(payload) {
  const { data } = await apiClient.post('/reports', payload);
  return { report: data, isDemo: false };
}

/**
 * Format an incident into a clean plain-text cybercrime report for copy/download.
 */
export function formatIncidentReportText(incident, user) {
  const timestamp = incident.createdAt
    ? new Date(incident.createdAt).toLocaleString()
    : new Date().toLocaleString();
  const phrases = (incident.suspiciousPhrases || incident.detectedLabels || []).join(', ') || 'None';

  return [
    '============================================================',
    'DIGITAL ARREST & COERCION SHIELD - INCIDENT REPORT',
    '============================================================',
    `Report Generated : ${new Date().toLocaleString()}`,
    `Citizen Name     : ${user?.name || 'Citizen User'}`,
    `Citizen Email    : ${user?.email || 'Not provided'}`,
    '------------------------------------------------------------',
    `Incident ID      : ${incident.id || incident._id || 'N/A'}`,
    `Incident Date    : ${timestamp}`,
    `Source           : ${incident.source || 'Manual / Microphone'}`,
    `Risk Score       : ${incident.riskScore ?? 0}/100 (${incident.riskLevel || 'LOW'})`,
    `Suspicious Phrases: ${phrases}`,
    '------------------------------------------------------------',
    'CONVERSATION TRANSCRIPT:',
    incident.transcript || 'No transcript provided.',
    '------------------------------------------------------------',
    'SUSPICIOUS ACTIVITY EXPLANATION:',
    incident.explanation || incident.summary || 'Flagged for review.',
    '------------------------------------------------------------',
    'REPORTING CHANNELS (INDIA):',
    '- National Cybercrime Portal : https://cybercrime.gov.in/',
    '- Cybercrime Helpline        : 1930 (24x7)',
    '============================================================',
  ].join('\n');
}
