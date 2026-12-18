import crypto from 'crypto';
import { dataStore } from '../services/dataStore.js';

function sanitizeContact(contact) {
  if (!contact) return null;
  const { verificationOtp, verificationToken, ...safe } = contact;
  void verificationOtp;
  void verificationToken;
  return safe;
}

export async function listContacts(req, res, next) {
  try {
    const contacts = await dataStore.listContacts(req.user.id);
    return res.json({ contacts: contacts.map(sanitizeContact) });
  } catch (err) {
    return next(err);
  }
}

export async function addContact(req, res, next) {
  try {
    const { name, relation = 'Trusted Contact', phone, email, notificationPreferences } = req.body || {};
    if (!name || !String(name).trim() || !phone || !String(phone).trim()) {
      return res.status(400).json({ error: 'name and phone are required.' });
    }
    const contact = await dataStore.createContact({
      userId: req.user.id,
      name: String(name).trim(),
      relation: String(relation || '').trim() || 'Trusted Contact',
      phone: String(phone).trim(),
      email: String(email || '').trim(),
      notificationPreferences
    });
    return res.status(201).json({ contact: sanitizeContact(contact) });
  } catch (err) {
    return next(err);
  }
}

export async function updateContact(req, res, next) {
  try {
    const { name, relation, phone, email, notificationPreferences } = req.body || {};
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (relation !== undefined) updates.relation = relation;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (notificationPreferences !== undefined) {
      updates.notificationPreferences = {
        sms: Boolean(notificationPreferences.sms ?? true),
        push: Boolean(notificationPreferences.push ?? true),
        call: Boolean(notificationPreferences.call ?? false)
      };
    }

    const contact = await dataStore.updateContact({
      contactId: req.params.id,
      userId: req.user.id,
      updates
    });
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found.' });
    }
    return res.json({ contact: sanitizeContact(contact) });
  } catch (err) {
    return next(err);
  }
}

export async function sendContactVerification(req, res, next) {
  try {
    const existing = await dataStore.findContact({
      contactId: req.params.id,
      userId: req.user.id
    });
    if (!existing) {
      return res.status(404).json({ error: 'Contact not found.' });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const token = crypto.randomBytes(16).toString('hex');

    await dataStore.updateContact({
      contactId: req.params.id,
      userId: req.user.id,
      updates: {
        verificationOtp: otp,
        verificationToken: token
      }
    });

    const showOtpPreview =
      process.env.NODE_ENV !== 'production' || process.env.EXPOSE_DEMO_OTP === 'true';

    return res.json({
      status: 'verification_sent',
      contactId: String(existing.id || existing._id),
      ...(showOtpPreview ? { otpPreview: otp, verificationToken: token } : {}),
      note: showOtpPreview
        ? 'Development/demo OTP preview enabled.'
        : 'Verification code generated; configure an SMS/email gateway for external delivery.'
    });
  } catch (err) {
    return next(err);
  }
}

export async function verifyContact(req, res, next) {
  try {
    const { otp, token } = req.body || {};
    if (!otp && !token) {
      return res.status(400).json({ error: 'otp or token is required to verify contact.' });
    }

    const contact = await dataStore.findContact({
      contactId: req.params.id,
      userId: req.user.id
    });
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found.' });
    }

    const otpMatches = otp && contact.verificationOtp && String(otp) === String(contact.verificationOtp);
    const tokenMatches =
      token && contact.verificationToken && String(token) === String(contact.verificationToken);

    if (!otpMatches && !tokenMatches) {
      return res.status(400).json({ error: 'Invalid verification OTP or token.' });
    }

    const updated = await dataStore.updateContact({
      contactId: req.params.id,
      userId: req.user.id,
      updates: {
        verified: true,
        verifiedAt: new Date().toISOString(),
        verificationOtp: '',
        verificationToken: ''
      }
    });

    return res.json({ verified: true, contact: sanitizeContact(updated) });
  } catch (err) {
    return next(err);
  }
}

export async function removeContact(req, res, next) {
  try {
    const deleted = await dataStore.deleteContact({
      contactId: req.params.id,
      userId: req.user.id
    });
    if (!deleted) {
      return res.status(404).json({ error: 'Contact not found.' });
    }
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
}
