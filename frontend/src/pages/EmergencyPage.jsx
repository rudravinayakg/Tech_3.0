import { useState } from 'react';
import { api } from '../services/api';
import { useShield } from '../context/ShieldContext';

export default function EmergencyPage() {
  const { token, contacts, incidents } = useShield();
  const [userConfirmed, setUserConfirmed] = useState(false);
  const [includeSummary, setIncludeSummary] = useState(false);
  const [customMessage, setCustomMessage] = useState(
    'I may be receiving a digital arrest scam call. Please call me immediately and help me verify.'
  );
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleNotify = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const latestIncident = incidents[0];
      const res = await api.notifyEmergency(token, {
        userConfirmed,
        includeSummary,
        incidentId: latestIncident?.id || latestIncident?._id,
        customMessage
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid-2">
      <div className="card card-danger">
        <h3>National Cybercrime Assistance (India)</h3>
        <p style={{ color: '#fecaca', lineHeight: 1.6 }}>
          Real law enforcement agencies (Police, CBI, ED, RBI) <strong>never</strong> place citizens
          under &ldquo;digital arrest&rdquo; on WhatsApp/Skype video calls or demand money transfers to
          escape arrest.
        </p>

        <div className="row-actions" style={{ marginTop: '1rem' }}>
          <a href="tel:1930" className="btn btn-danger">
            Call Cybercrime Helpline 1930
          </a>
          <a
            href="https://cybercrime.gov.in/"
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary"
          >
            Open cybercrime.gov.in
          </a>
        </div>

        <ul style={{ marginTop: '1rem', paddingLeft: '1.15rem', lineHeight: 1.65 }}>
          <li>Disconnect the call immediately and do not share OTPs or PINs.</li>
          <li>Take screenshots of caller numbers, chat logs, and UPI/bank transaction IDs.</li>
          <li>Call 1930 within the golden hour to freeze fraudulent transfers.</li>
        </ul>
      </div>

      <div className="card">
        <h3>Notify Trusted Contacts (User Confirmation Required)</h3>
        <p className="muted">
          Saved contacts: <strong>{contacts.length}</strong>. Private transcripts are never shared without
          your explicit consent.
        </p>

        <form onSubmit={handleNotify}>
          <div className="field-group">
            <label>Emergency Message</label>
            <textarea
              className="textarea"
              style={{ minHeight: '90px' }}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
            <input
              type="checkbox"
              checked={includeSummary}
              onChange={(e) => setIncludeSummary(e.target.checked)}
            />
            <span>Include latest incident reference ID (optional)</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <input
              type="checkbox"
              checked={userConfirmed}
              onChange={(e) => setUserConfirmed(e.target.checked)}
            />
            <strong>I explicitly confirm sending this alert to my trusted contacts.</strong>
          </label>

          {error && <p style={{ color: '#f87171' }}>{error}</p>}

          <button type="submit" className="btn btn-danger" disabled={busy || !userConfirmed}>
            {busy ? 'Dispatching...' : 'Send Emergency Alert to Family'}
          </button>
        </form>

        {result && (
          <div
            style={{
              marginTop: '1rem',
              padding: '0.8rem',
              borderRadius: '10px',
              background: 'rgba(34, 197, 94, 0.12)',
              border: '1px solid rgba(34, 197, 94, 0.4)'
            }}
          >
            <strong>Status: {result.status}</strong>
            <div className="muted" style={{ marginTop: '0.3rem' }}>
              {result.note}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
