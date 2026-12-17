import { useState } from 'react';
import { api } from '../services/api';
import { useShield } from '../context/ShieldContext';

export default function ContactsPage() {
  const { token, contacts, refreshData } = useShield();
  const [form, setForm] = useState({ name: '', relation: '', phone: '', email: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.addContact(token, form);
      setForm({ name: '', relation: '', phone: '', email: '' });
      await refreshData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id) => {
    await api.deleteContact(token, id);
    await refreshData();
  };

  return (
    <div className="grid-2">
      <div className="card">
        <h3>Add Trusted Family Contact</h3>
        <p className="muted">
          Trusted contacts are only notified when you explicitly confirm an emergency alert.
        </p>

        <form onSubmit={handleAdd}>
          <div className="field-group">
            <label>Contact Name</label>
            <input
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Priya Sharma"
            />
          </div>
          <div className="field-group">
            <label>Relationship</label>
            <input
              className="input"
              required
              value={form.relation}
              onChange={(e) => setForm({ ...form, relation: e.target.value })}
              placeholder="Sister / Father / Friend"
            />
          </div>
          <div className="field-group">
            <label>Phone Number</label>
            <input
              className="input"
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 9876543210"
            />
          </div>
          <div className="field-group">
            <label>Email (Optional)</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="priya@example.com"
            />
          </div>

          {error && <p style={{ color: '#f87171' }}>{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Save Trusted Contact'}
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Saved Trusted Contacts ({contacts.length})</h3>
        {contacts.length === 0 ? (
          <p className="muted">No trusted contacts added yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {contacts.map((c) => (
              <div
                key={c.id || c._id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.75rem',
                  background: '#071226',
                  border: '1px solid #1f3b73',
                  borderRadius: '10px'
                }}
              >
                <div>
                  <strong>{c.name}</strong> <span className="muted">({c.relation})</span>
                  <div className="muted">{c.phone}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleDelete(c.id || c._id)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
