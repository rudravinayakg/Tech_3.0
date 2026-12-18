import apiClient from './api';

/**
 * Trusted Contacts & Emergency Alert Service
 *
 * Proposed Backend Endpoints (Member 2 + Member 4):
 * - GET    /contacts          -> { contacts: [...] }
 * - POST   /contacts          -> { name, phone, relation, email } => { contact }
 * - PUT    /contacts/:id      -> { name, phone, relation, email } => { contact }
 * - DELETE /contacts/:id      -> { ok: true }
 * - POST   /emergency/notify  -> { userConfirmed, includeSummary, customMessage, incidentId }
 */

const LOCAL_CONTACTS_KEY = 'dacs_demo_contacts';

function isDemoSession() {
  return localStorage.getItem('dacs_demo') === 'true';
}

const DEFAULT_DEMO_CONTACTS = [
  {
    id: 'demo-c-1',
    name: 'Priya Sharma',
    phone: '+91 98765 43210',
    relation: 'Sister',
  },
  {
    id: 'demo-c-2',
    name: 'Rajesh Sharma',
    phone: '+91 98111 22334',
    relation: 'Father',
  },
];

function readLocalContacts() {
  try {
    const raw = localStorage.getItem(LOCAL_CONTACTS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_CONTACTS_KEY, JSON.stringify(DEFAULT_DEMO_CONTACTS));
      return DEFAULT_DEMO_CONTACTS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_DEMO_CONTACTS;
  }
}

function writeLocalContacts(list) {
  localStorage.setItem(LOCAL_CONTACTS_KEY, JSON.stringify(list));
}

function addLocalContact(payload) {
  const list = readLocalContacts();
  const contact = {
    id: `demo-c-${Date.now()}`,
    name: payload.name.trim(),
    phone: payload.phone.trim(),
    relation: payload.relation?.trim() || 'Trusted Contact',
  };
  writeLocalContacts([contact, ...list]);
  return contact;
}

function updateLocalContact(id, payload) {
  const list = readLocalContacts();
  const updated = list.map((contact) =>
    (contact.id || contact._id) === id
      ? {
          ...contact,
          name: payload.name.trim(),
          phone: payload.phone.trim(),
          relation: payload.relation?.trim() || contact.relation,
        }
      : contact
  );
  writeLocalContacts(updated);
  return updated.find((contact) => (contact.id || contact._id) === id);
}

function deleteLocalContact(id) {
  writeLocalContacts(readLocalContacts().filter((contact) => (contact.id || contact._id) !== id));
}

export async function getContacts() {
  if (isDemoSession()) {
    return { contacts: readLocalContacts(), isDemo: true };
  }
  try {
    const { data } = await apiClient.get('/contacts');
    return { contacts: data.contacts || [], isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return { contacts: readLocalContacts(), isDemo: true };
  }
}

export async function addContact(payload) {
  if (isDemoSession()) {
    return { contact: addLocalContact(payload), isDemo: true };
  }
  try {
    const { data } = await apiClient.post('/contacts', payload);
    return { contact: data.contact || data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    const list = readLocalContacts();
    const created = {
      id: `demo-c-${Date.now()}`,
      name: payload.name.trim(),
      phone: payload.phone.trim(),
      relation: payload.relation?.trim() || 'Trusted Contact',
    };
    const updated = [created, ...list];
    writeLocalContacts(updated);
    return { contact: created, isDemo: true };
  }
}

export async function updateContact(id, payload) {
  if (isDemoSession()) {
    return { contact: updateLocalContact(id, payload), isDemo: true };
  }
  try {
    const { data } = await apiClient.put(`/contacts/${id}`, payload);
    return { contact: data.contact || data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    const list = readLocalContacts();
    const updated = list.map((c) =>
      (c.id || c._id) === id
        ? {
            ...c,
            name: payload.name.trim(),
            phone: payload.phone.trim(),
            relation: payload.relation?.trim() || c.relation,
          }
        : c
    );
    writeLocalContacts(updated);
    return { contact: updated.find((c) => (c.id || c._id) === id), isDemo: true };
  }
}

export async function deleteContact(id) {
  if (isDemoSession()) {
    deleteLocalContact(id);
    return { ok: true, isDemo: true };
  }
  try {
    await apiClient.delete(`/contacts/${id}`);
    return { ok: true, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    const list = readLocalContacts().filter((c) => (c.id || c._id) !== id);
    writeLocalContacts(list);
    return { ok: true, isDemo: true };
  }
}

/**
 * Send emergency alert ONLY when userConfirmed === true.
 */
export async function sendEmergencyAlert({
  userConfirmed,
  customMessage,
  includeSummary = false,
  incidentId = null,
  contacts = [],
}) {
  if (!userConfirmed) {
    throw new Error('Explicit user confirmation is required before sending emergency alerts.');
  }

  if (isDemoSession()) {
    return {
      status: 'Demo Alert Logged',
      notifiedCount: contacts.length,
      note: `Demo mode: Confirmed alert prepared for ${contacts.length} trusted contact(s). Connect Member 4's SMS/WhatsApp gateway to dispatch live messages.`,
      sentAt: new Date().toISOString(),
      isDemo: true,
    };
  }

  try {
    const { data } = await apiClient.post('/emergency/notify', {
      userConfirmed: true,
      includeSummary,
      incidentId,
      customMessage,
    });
    return { ...data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return {
      status: 'Demo Alert Logged',
      notifiedCount: contacts.length,
      note: `Demo mode: Confirmed alert prepared for ${contacts.length} trusted contact(s). Connect Member 4's SMS/WhatsApp gateway to dispatch live messages.`,
      sentAt: new Date().toISOString(),
      isDemo: true,
    };
  }
}
