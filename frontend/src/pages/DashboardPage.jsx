import ProtectionToggle from '../components/ProtectionToggle';
import RiskGauge from '../components/RiskGauge';
import ThreatChart from '../components/ThreatChart';
import { useShield } from '../context/ShieldContext';

export default function DashboardPage({ onNavigate }) {
  const { latestAnalysis, alerts, incidents, contacts } = useShield();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <ProtectionToggle />

      <div className="grid-3">
        <div className="card">
          <div className="muted">Analyzed Incidents</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {incidents.length}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '0.6rem' }}
            onClick={() => onNavigate('incidents')}
          >
            View History
          </button>
        </div>

        <div className="card">
          <div className="muted">Triggered Scam Alerts</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: alerts.length ? '#f87171' : '#4ade80', marginTop: '0.25rem' }}>
            {alerts.length}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '0.6rem' }}
            onClick={() => onNavigate('monitor')}
          >
            Analyze Message / Call
          </button>
        </div>

        <div className="card">
          <div className="muted">Trusted Family Contacts</div>
          <div style={{ fontSize: '2rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {contacts.length}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '0.6rem' }}
            onClick={() => onNavigate('contacts')}
          >
            Manage Contacts
          </button>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>Latest Risk Assessment</h3>
          <RiskGauge
            score={latestAnalysis?.riskScore ?? 0}
            level={latestAnalysis?.riskLevel ?? 'Low'}
          />
          {latestAnalysis?.summary && (
            <p style={{ marginTop: '0.85rem', marginBottom: 0 }}>{latestAnalysis.summary}</p>
          )}
        </div>

        <div className="card">
          <h3>Detected Threat Confidence</h3>
          <ThreatChart categories={latestAnalysis?.detectedCategories || []} />
        </div>
      </div>
    </div>
  );
}
