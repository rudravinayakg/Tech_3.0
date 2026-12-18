import { dataStore } from '../services/dataStore.js';
import { generateIncidentPdfBuffer } from '../utils/pdfGenerator.js';

const VALID_STATUSES = new Set(['flagged', 'reviewed', 'reported', 'safe']);

export async function createReport(req, res, next) {
  try {
    const { incidentId, callerInfo, platform, notes, transcript, riskScore, riskLevel, status } = req.body || {};

    let reportIncident;
    if (incidentId) {
      reportIncident = await dataStore.updateIncidentReport({
        incidentId,
        userId: req.user.id,
        callerInfo,
        platform,
        notes,
        status: status && VALID_STATUSES.has(status) ? status : undefined
      });
    }

    if (!reportIncident) {
      if (!transcript) {
        return res.status(400).json({ error: 'Provide an existing incidentId or transcript details.' });
      }
      reportIncident = await dataStore.createIncident({
        userId: req.user.id,
        source: 'manual_report',
        transcript,
        riskScore: typeof riskScore === 'number' ? riskScore : 50,
        riskLevel: riskLevel || 'Medium',
        confidenceScore: 0,
        evidence: [],
        explanation: notes || 'Manually preserved incident report.',
        summary: notes || 'Manually preserved incident report.',
        status: status && VALID_STATUSES.has(status) ? status : 'reported',
        callerInfo: callerInfo || '',
        platform: platform || '',
        notes: notes || '',
        preservedForReport: true,
        detectedCategories: [],
        recommendedActions: [
          'Call National Cybercrime Helpline 1930 immediately if money was transferred.',
          'Submit preserved transcript & caller details on https://cybercrime.gov.in/.'
        ]
      });
    }

    return res.status(201).json({
      report: reportIncident,
      cybercrimeResources: {
        helpline: '1930',
        portal: 'https://cybercrime.gov.in/'
      }
    });
  } catch (err) {
    return next(err);
  }
}

export async function listIncidents(req, res, next) {
  try {
    const { riskLevel } = req.query || {};
    const incidents = await dataStore.listIncidents(req.user.id, { riskLevel });
    return res.json({ incidents });
  } catch (err) {
    return next(err);
  }
}

export async function getIncidentDetail(req, res, next) {
  try {
    const incident = await dataStore.getIncidentById({
      incidentId: req.params.id,
      userId: req.user.id
    });
    if (!incident) {
      return res.status(404).json({ error: 'Incident report not found.' });
    }
    return res.json({ incident });
  } catch (err) {
    return next(err);
  }
}

export async function updateIncidentStatus(req, res, next) {
  try {
    const { status, callerInfo, platform, notes } = req.body || {};
    if (status !== undefined && !VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid incident status.' });
    }
    const updated = await dataStore.updateIncidentReport({
      incidentId: req.params.id,
      userId: req.user.id,
      callerInfo,
      platform,
      notes,
      status
    });
    if (!updated) {
      return res.status(404).json({ error: 'Incident report not found.' });
    }
    return res.json({ incident: updated });
  } catch (err) {
    return next(err);
  }
}

export async function downloadIncidentPdf(req, res, next) {
  try {
    const incident = await dataStore.getIncidentById({
      incidentId: req.params.id,
      userId: req.user.id
    });
    if (!incident) {
      return res.status(404).json({ error: 'Incident report not found.' });
    }
    const user = await dataStore.findUserById(req.user.id);
    const pdfBuffer = generateIncidentPdfBuffer(incident, user || req.user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="coercion-shield-report-${String(incident.id || incident._id)}.pdf"`
    );
    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
}
