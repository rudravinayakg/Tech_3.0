import { dataStore } from '../services/dataStore.js';

export async function listContacts(req, res, next) {
  try {
    const contacts = await dataStore.listContacts(req.user.id);
    return res.json({ contacts });
  } catch (err) {
    return next(err);
  }
}

export async function addContact(req, res, next) {
  try {
    const { name, relation, phone, email } = req.body || {};
    if (!name || !relation || !phone) {
      return res.status(400).json({ error: 'name, relation, and phone are required.' });
    }
    const contact = await dataStore.createContact({
      userId: req.user.id,
      name,
      relation,
      phone,
      email
    });
    return res.status(201).json({ contact });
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
