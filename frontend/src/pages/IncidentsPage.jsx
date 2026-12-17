import { useState } from 'react';
import { api } from '../services/api';
import { useShield } from '../context/ShieldContext';

export default function IncidentsPage() {
  const { token, incidents, refreshData } = useShield();
  const [savingId, setSavingId] = useState('');
  const [status, setStatus] = useState('');

  const handlePreserve = async (inc) => {
    const id = inc.id || inc._id;
    setSavingId(id);
    setStatus('');
    try {
      await api.createReport(token, {
        incidentId: id,
        platform: inc.source || 'Unknown',
        notes: 'Preserved by user from Incident History for Cybercrime 1930 evidence.'
      });
      await refreshData();
      setStatus('Incident preserved as evidence record.');
    } finally {
      setSavingId('');
    }
  };

  return (
    <div className="card">
      <h3>Incident History & Evidence Preservation</h3>
      <p className="muted">
        Review analyzed conversations and preserve high-risk transcripts before reporting to 1930 or cybercrime.gov.in.
      </p>
      {status && <p style={{ color: '#4ade80' }}>{status}</p>}

      {incidents.length === 0 ? (
        <p className="muted">No incidents recorded yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {incidents.map((inc) => {
            const id = inc.id || inc._id;
            const badge =
              inc.riskLevel === 'High'
                ? 'badge-high'
                : inc.riskLevel === 'Medium'
                ? 'badge-medium'
                : 'badge-low';

            return (
              <div
                key={id}
                style={{
                  padding: '0.9rem',
                  borderRadius: '10px',
                  background: '#071226',
                  border: '1px solid #1f3b73'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span className={`badge ${badge}`}>
                    {inc.riskLevel} • {inc.riskScore}/100
                  </span>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    Source: {inc.source} • {inc.preservedForReport ? 'Evidence Preserved' : 'Logged'}
                  </span>
                </div>
                <p style={{ margin: '0.6rem 0' }}>{inc.transcript}</p>
                {!inc.preservedForReport && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={savingId === id}
                    onClick={() => handlePreserve(inc)}
                  >
                    {savingId === id ? 'Preserving...' : 'Preserve as Evidence'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
