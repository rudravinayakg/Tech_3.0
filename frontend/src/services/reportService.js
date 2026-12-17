import apiClient from './api';

/**
 * Incident & Cybercrime Report Service
 *
 * Proposed Backend Endpoints (Member 2):
 * - GET  /reports -> { incidents: [...] }
 * - POST /reports -> { incidentId, platform, notes } => { report }
 */

const LOCAL_INCIDENTS_KEY = 'dacs_demo_incidents';

const DEFAULT_DEMO_INCIDENTS = [
  {
    id: 'demo-inc-1',
    transcript: 'Pay immediately or you will be arrested. Do not tell anyone.',
    riskScore: 92,
    riskLevel: 'HIGH',
    explanation: 'Urgent payment demand combined with arrest threat and isolation tactic.',
    suspiciousPhrases: ['Pay immediately', 'you will be arrested', 'Do not tell anyone'],
    source: 'Live Monitor (Demo)',
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
  },
  {
    id: 'demo-inc-2',
    transcript: 'Your bank account is under police investigation.',
    riskScore: 54,
    riskLevel: 'MEDIUM',
    explanation: 'Claims bank account is under police investigation without official verification.',
    suspiciousPhrases: ['bank account', 'police investigation'],
    source: 'Manual Text Check (Demo)',
    createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
];

export function readLocalIncidents() {
  try {
    const raw = localStorage.getItem(LOCAL_INCIDENTS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_INCIDENTS_KEY, JSON.stringify(DEFAULT_DEMO_INCIDENTS));
      return DEFAULT_DEMO_INCIDENTS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_DEMO_INCIDENTS;
  }
}

export function saveLocalIncident(incident) {
  const list = readLocalIncidents();
  const updated = [incident, ...list].slice(0, 50);
  localStorage.setItem(LOCAL_INCIDENTS_KEY, JSON.stringify(updated));
  return updated;
}

export async function getIncidents() {
  try {
    const { data } = await apiClient.get('/reports');
    return { incidents: data.incidents || [], isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return { incidents: readLocalIncidents(), isDemo: true };
  }
}

export async function createIncidentReport(payload) {
  try {
    const { data } = await apiClient.post('/reports', payload);
    return { report: data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return {
      report: {
        id: `demo-rep-${Date.now()}`,
        ...payload,
        createdAt: new Date().toISOString(),
      },
      isDemo: true,
    };
  }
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
