import { dataStore } from '../services/dataStore.js';

export async function createReport(req, res, next) {
  try {
    const { incidentId, callerInfo, platform, notes, transcript, riskScore, riskLevel } = req.body || {};

    let reportIncident;
    if (incidentId) {
      reportIncident = await dataStore.updateIncidentReport({
        incidentId,
        userId: req.user.id,
        callerInfo,
        platform,
        notes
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
    const incidents = await dataStore.listIncidents(req.user.id);
    return res.json({ incidents });
  } catch (err) {
    return next(err);
  }
}
