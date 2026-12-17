import { useShield } from '../context/ShieldContext';

export default function WarningModal({ onNavigate }) {
  const { activeWarning, setActiveWarning } = useShield();

  if (!activeWarning) return null;

  const detected = activeWarning.detectedLabels || [];
  const actions = activeWarning.recommendedActions || [
    'Do not transfer money.',
    'Do not share OTP or banking details.',
    'Independently verify the caller.',
    'Contact a trusted person.'
  ];

  return (
    <div className="modal-backdrop" role="alertdialog" aria-modal="true">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <span className="badge badge-high">CRITICAL ALERT • {activeWarning.riskScore}/100</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setActiveWarning(null)}
          >
            Dismiss
          </button>
        </div>

        <h2 style={{ color: '#fca5a5', marginTop: '0.85rem', marginBottom: '0.5rem' }}>
          {activeWarning.title || 'WARNING: POSSIBLE DIGITAL ARREST SCAM'}
        </h2>

        {detected.length > 0 && (
          <div style={{ marginBottom: '0.9rem' }}>
            <strong>Detected:</strong>
            <ul style={{ margin: '0.4rem 0 0 1.2rem', color: '#fecaca' }}>
              {detected.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
        )}

        <div style={{ marginBottom: '1.1rem' }}>
          <strong>Recommended actions:</strong>
          <ul style={{ margin: '0.4rem 0 0 1.2rem', color: '#f8fafc' }}>
            {actions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>

        <div className="row-actions">
          <a href="tel:1930" className="btn btn-danger">
            Call Helpline 1930
          </a>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActiveWarning(null);
              onNavigate('emergency');
            }}
          >
            Open Emergency Assistance
          </button>
        </div>
      </div>
    </div>
  );
}
