import { useState } from 'react';
import { useShield } from '../context/ShieldContext';

export default function ProtectionToggle() {
  const { protectionOn, toggleProtection, activeSession } = useShield();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleToggle = async () => {
    setBusy(true);
    setError('');
    try {
      await toggleProtection();
    } catch (err) {
      setError(err.message || 'Failed to update protection state.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
      <div>
        <h3 style={{ marginBottom: '0.25rem' }}>
          Real-Time Protection: {protectionOn ? 'ACTIVE' : 'STANDBY'}
        </h3>
        <p className="muted" style={{ margin: 0 }}>
          {protectionOn
            ? `Monitoring session active (${activeSession?.id || activeSession?._id || 'live'}). Explicit permission mode.`
            : 'Turn Protection ON when starting a supervised session or analyzing suspicious calls/messages.'}
        </p>
        {error && <p style={{ color: '#f87171', margin: '0.4rem 0 0', fontSize: '0.85rem' }}>{error}</p>}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleToggle}
        className={`btn ${protectionOn ? 'btn-danger' : 'btn-success'}`}
      >
        {busy ? 'Updating...' : protectionOn ? 'Turn Protection OFF' : 'Turn Protection ON'}
      </button>
    </div>
  );
}
