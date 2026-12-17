import RiskGauge from '../components/RiskGauge';
import ThreatChart from '../components/ThreatChart';
import { useShield } from '../context/ShieldContext';

export default function RiskAnalysisPage() {
  const { latestAnalysis, alerts, acknowledgeAlertItem } = useShield();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="grid-2">
        <div className="card">
          <h3>Overall Heuristic Risk Score</h3>
          <RiskGauge
            score={latestAnalysis?.riskScore ?? 0}
            level={latestAnalysis?.riskLevel ?? 'Low'}
          />
          <p className="muted" style={{ marginTop: '0.8rem' }}>
            {latestAnalysis?.scoreNote ||
              'Risk Score (0–100) indicates combined coercion severity; Detection Confidence (0–100%) indicates linguistic match clarity per category.'}
          </p>
        </div>

        <div className="card">
          <h3>Contextual Signals & Summary</h3>
          <p>{latestAnalysis?.summary || 'Run an analysis on the Live Monitor tab to see contextual signals.'}</p>
          {latestAnalysis?.contextSignals?.length > 0 && (
            <ul style={{ paddingLeft: '1.1rem', color: '#cbd5e1' }}>
              {latestAnalysis.contextSignals.map((sig) => (
                <li key={sig}>{sig}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card">
        <h3>Threat Category Breakdown & Confidence Chart</h3>
        <ThreatChart categories={latestAnalysis?.detectedCategories || []} />
      </div>

      <div className="card">
        <h3>Recent High-Risk Alerts ({alerts.length})</h3>
        {alerts.length === 0 ? (
          <p className="muted">No high-risk alerts triggered yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {alerts.map((a) => (
              <div
                key={a.id || a._id}
                style={{
                  padding: '0.75rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  background: 'rgba(239, 68, 68, 0.08)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <strong style={{ color: '#fca5a5' }}>{a.title}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="badge badge-high">Score {a.riskScore}/100</span>
                    {!a.acknowledged ? (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.25rem 0.6rem', fontSize: '0.78rem' }}
                        onClick={() => acknowledgeAlertItem(a.id || a._id)}
                      >
                        Acknowledge
                      </button>
                    ) : (
                      <span className="badge badge-low">Reviewed</span>
                    )}
                  </div>
                </div>
                <div className="muted" style={{ marginTop: '0.3rem' }}>
                  {(a.detectedLabels || []).join(' • ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
