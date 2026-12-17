import { useState } from 'react';
import {
  UserPlus,
  Pencil,
  Trash2,
  BellRing,
  Phone,
  CheckCircle2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import AlertModal from '../components/AlertModal';
import { useShield } from '../context/ShieldContext';

export default function TrustedContacts() {
  const { contacts, addContactItem, editContactItem, removeContactItem, triggerEmergencyAlert } =
    useShield();

  const [form, setForm] = useState({ name: '', phone: '', relation: '' });
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Emergency alert confirmation modal state
  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [alertMessage, setAlertMessage] = useState(
    'I may be targeted by a Digital Arrest / coercion scam call. Please call me immediately to verify.'
  );
  const [includeSummary, setIncludeSummary] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [alertResult, setAlertResult] = useState(null);

  const validateForm = () => {
    if (!form.name.trim() || form.name.trim().length < 2) {
      return 'Please enter a valid contact name.';
    }
    if (!form.phone.trim() || form.phone.replace(/\D/g, '').length < 7) {
      return 'Please enter a valid phone number.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErr = validateForm();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError('');
    setSuccessMsg('');
    setBusy(true);
    try {
      if (editingId) {
        await editContactItem(editingId, form);
        setSuccessMsg('Trusted contact updated.');
        setEditingId(null);
      } else {
        await addContactItem(form);
        setSuccessMsg('Trusted contact added.');
      }
      setForm({ name: '', phone: '', relation: '' });
    } catch (err) {
      setError(err.message || 'Could not save contact.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEdit = (contact) => {
    setEditingId(contact.id || contact._id);
    setForm({
      name: contact.name || '',
      phone: contact.phone || '',
      relation: contact.relation || '',
    });
    setError('');
    setSuccessMsg('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm({ name: '', phone: '', relation: '' });
    setError('');
  };

  const handleDelete = async (id) => {
    setError('');
    setSuccessMsg('');
    try {
      await removeContactItem(id);
      if (editingId === id) handleCancelEdit();
      setSuccessMsg('Contact removed.');
    } catch (err) {
      setError(err.message || 'Failed to delete contact.');
    }
  };

  const handleConfirmEmergency = async () => {
    setSendingAlert(true);
    setError('');
    try {
      const res = await triggerEmergencyAlert({
        userConfirmed: true,
        customMessage: alertMessage,
        includeSummary,
      });
      setAlertResult(res);
      setShowEmergencyModal(false);
    } catch (err) {
      setError(err.message || 'Failed to send alert.');
    } finally {
      setSendingAlert(false);
    }
  };

  return (
    <div className="page-stack">
      {/* Emergency Alert Banner */}
      <div className="card emergency-banner">
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#991b1b' }}>
            <ShieldAlert size={20} />
            Emergency Family Alert
          </h3>
          <p className="muted" style={{ margin: '0.35rem 0 0' }}>
            Emergency alerts are <strong>never</strong> sent automatically. You will always be asked
            to confirm before notifying your {contacts.length} trusted contact(s).
          </p>
        </div>

        <button
          type="button"
          className="btn btn-danger"
          disabled={contacts.length === 0}
          onClick={() => setShowEmergencyModal(true)}
        >
          <BellRing size={17} />
          Send Emergency Alert
        </button>
      </div>

      {alertResult && (
        <div className="alert-inline alert-success">
          <CheckCircle2 size={18} />
          <div>
            <strong>{alertResult.status}:</strong> {alertResult.note}
          </div>
        </div>
      )}

      <div className="grid-2">
        {/* Add / Edit Contact Form */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserPlus size={19} style={{ color: '#2563eb' }} />
            {editingId ? 'Edit Trusted Contact' : 'Add Trusted Contact'}
          </h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Add family members or close friends who can verify suspicious calls for you.
          </p>

          <form onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label htmlFor="contact-name">Contact Name</label>
              <input
                id="contact-name"
                type="text"
                className="input"
                placeholder="Priya Sharma"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="contact-phone">Phone Number</label>
              <input
                id="contact-phone"
                type="tel"
                className="input"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="contact-relation">Relationship (Optional)</label>
              <input
                id="contact-relation"
                type="text"
                className="input"
                placeholder="Sister / Father / Spouse"
                value={form.relation}
                onChange={(e) => setForm({ ...form, relation: e.target.value })}
              />
            </div>

            {error && <div className="alert-inline alert-error">{error}</div>}
            {successMsg && (
              <div className="alert-inline alert-success">
                <CheckCircle2 size={16} />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="row-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Saving...' : editingId ? 'Update Contact' : 'Add Contact'}
              </button>
              {editingId && (
                <button type="button" className="btn btn-outline" onClick={handleCancelEdit}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Contact List */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Users size={19} style={{ color: '#2563eb' }} />
            Trusted Contact List ({contacts.length})
          </h3>

          {contacts.length === 0 ? (
            <p className="muted">
              No trusted contacts saved yet. Add at least one family member on the left.
            </p>
          ) : (
            <div className="contact-list">
              {contacts.map((contact) => {
                const id = contact.id || contact._id;
                return (
                  <div key={id} className="contact-row">
                    <div>
                      <div className="contact-name">
                        {contact.name}
                        {contact.relation && (
                          <span className="contact-relation">({contact.relation})</span>
                        )}
                      </div>
                      <div className="contact-phone">
                        <Phone size={13} />
                        <span>{contact.phone}</span>
                      </div>
                    </div>

                    <div className="contact-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Edit contact"
                        aria-label={`Edit ${contact.name}`}
                        onClick={() => handleStartEdit(contact)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        title="Delete contact"
                        aria-label={`Delete ${contact.name}`}
                        onClick={() => handleDelete(id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Confirmation Modal */}
      <AlertModal
        isOpen={showEmergencyModal}
        title="Confirm Emergency Alert"
        message={`You are about to notify ${contacts.length} trusted contact(s). Please review and confirm the message below:`}
        confirmLabel="Confirm & Send Alert"
        cancelLabel="Cancel"
        variant="danger"
        busy={sendingAlert}
        onConfirm={handleConfirmEmergency}
        onCancel={() => setShowEmergencyModal(false)}
      >
        <div className="field-group">
          <label htmlFor="emergency-msg">Alert Message</label>
          <textarea
            id="emergency-msg"
            className="textarea"
            style={{ minHeight: '85px' }}
            value={alertMessage}
            onChange={(e) => setAlertMessage(e.target.value)}
          />
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={includeSummary}
            onChange={(e) => setIncludeSummary(e.target.checked)}
          />
          <span>Include latest incident reference ID (optional)</span>
        </label>
      </AlertModal>
    </div>
  );
}
