import crypto from 'crypto';
import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

function generateHelplineReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `1930-${datePart}-${randomPart}`;
}

function buildNotifiedContacts(contacts, userName, customMessage, incidentId, helplineReference) {
  return contacts.map((c) => {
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
      verified: Boolean(c.verified),
      channel: channels[0] || 'hackathon_dispatch_log',
      channels: channels.length ? channels : ['sms'],
      messagePreview:
        customMessage ||
        `Coercion Shield Alert from ${userName}: Possible digital arrest/fraud call. Please contact me immediately. Ref: ${helplineReference || 'N/A'}`,
      includedIncidentId: incidentId || null,
      dispatchedAt: new Date().toISOString()
    };
  });
}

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
    const notifiedContacts = buildNotifiedContacts(
      contacts,
      req.user.name,
      customMessage,
      includeSummary ? incidentId || null : null,
      null
    );

    if (notifiedContacts.length > 0) {
      emitToUser(req.user.id, 'emergency:contacts_notified', {
        trigger: 'manual_notify',
        notifiedContacts,
        helpline: { number: '1930', portal: 'https://cybercrime.gov.in/' },
        notifiedAt: new Date().toISOString()
      });
    }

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

export async function triggerEmergencySOS(req, res, next) {
  try {
    const {
      location = null,
      audioSnippet = '',
      riskContext = null,
      sessionId,
      incidentId,
      customMessage
    } = req.body || {};

    const helplineReference = generateHelplineReference();
    const riskScore = Number(riskContext?.riskScore ?? 95);
    const riskLevel = riskContext?.riskLevel || 'High';

    const sosIncident = await dataStore.createIncident({
      userId: req.user.id,
      sessionId: sessionId || undefined,
      source: 'emergency_sos',
      transcript:
        riskContext?.summary ||
        customMessage ||
        'Emergency SOS triggered by user during suspected digital arrest / coercion attempt.',
      riskScore: Math.min(100, Math.max(0, riskScore)),
      riskLevel: ['Low', 'Medium', 'High'].includes(riskLevel) ? riskLevel : 'High',
      detectedCategories: riskContext?.detectedCategories || [],
      recommendedActions: [
        `Call National Cybercrime Helpline 1930 immediately (Reference: ${helplineReference}).`,
        'Do not transfer any money or share OTP/banking credentials.',
        'Submit preserved evidence on https://cybercrime.gov.in/.'
      ],
      location: location || undefined,
      audioSnippet: audioSnippet ? String(audioSnippet) : '',
      riskContext: {
        ...(riskContext || {}),
        linkedIncidentId: incidentId || null
      },
      helplineReference,
      preservedForReport: true
    });

    const contacts = await dataStore.listContacts(req.user.id);
    const notifiedContacts = buildNotifiedContacts(
      contacts,
      req.user.name,
      customMessage,
      String(sosIncident.id || sosIncident._id),
      helplineReference
    );

    const sosPayload = {
      sosId: String(sosIncident.id || sosIncident._id),
      sessionId: sessionId ? String(sessionId) : null,
      helplineReference,
      location,
      hasAudioSnippet: Boolean(audioSnippet),
      riskContext,
      notifiedCount: notifiedContacts.length,
      triggeredAt: new Date().toISOString()
    };

    emitToUser(req.user.id, 'emergency:sos_triggered', sosPayload);
    emitToUser(req.user.id, 'emergency:contacts_notified', {
      trigger: 'emergency_sos',
      sosId: sosPayload.sosId,
      helplineReference,
      notifiedContacts,
      helpline: {
        number: '1930',
        referenceNumber: helplineReference,
        portal: 'https://cybercrime.gov.in/'
      },
      notifiedAt: sosPayload.triggeredAt
    });

    return res.status(201).json({
      status: 'sos_triggered',
      incident: sosIncident,
      notifiedContacts,
      helpline: {
        number: '1930',
        referenceNumber: helplineReference,
        portal: 'https://cybercrime.gov.in/'
      }
    });
  } catch (err) {
    return next(err);
  }
}
