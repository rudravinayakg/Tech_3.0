import { dataStore } from '../services/dataStore.js';

export async function notifyEmergencyContacts(req, res, next) {
  try {
    const { userConfirmed, includeSummary = false, incidentId, customMessage } = req.body || {};

    // Privacy safeguard: never share incident or contact alerts without explicit user confirmation
    if (userConfirmed !== true) {
      return res.status(400).json({
        error: 'Explicit user confirmation (userConfirmed: true) is required before notifying trusted contacts.'
      });
    }

    const contacts = await dataStore.listContacts(req.user.id);
    const notifiedContacts = contacts.map((c) => ({
      id: String(c.id || c._id),
      name: c.name,
      relation: c.relation,
      phone: c.phone,
      channel: 'hackathon_dispatch_log',
      messagePreview:
        customMessage ||
        `Coercion Shield Alert from ${req.user.name}: Possible digital arrest/fraud call. Please contact me immediately.`,
      includedIncidentId: includeSummary ? incidentId || null : null,
      dispatchedAt: new Date().toISOString()
    }));

    return res.json({
      status: contacts.length > 0 ? 'dispatched' : 'no_contacts_configured',
      note: 'In production, integrate Twilio/SMS gateway or WhatsApp Business API for live SMS/call alerts.',
      notifiedContacts,
      helpline: {
        number: '1930',
        portal: 'https://cybercrime.gov.in/'
      }
    });
  } catch (err) {
    return next(err);
  }
}
