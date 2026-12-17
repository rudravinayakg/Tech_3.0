import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Mic,
  BrainCircuit,
  Users,
  FileText,
  AlertTriangle,
  MessageSquareText,
  Lightbulb,
  ArrowRight,
  UserCheck,
  PhoneIncoming,
  PhoneOff,
  ShieldAlert,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import { useShield } from '../context/ShieldContext';

const SAFETY_TIPS = [
  'Real Police, CBI, ED, or RBI officers never place citizens under "digital arrest" on video calls.',
  'Never transfer money to "verify" bank accounts or escape an alleged arrest warrant.',
  'Scammers demand secrecy ("do not tell anyone"). Always hang up and call a trusted family member.',
  'Report suspected financial cyber fraud immediately on helpline 1930 or cybercrime.gov.in.',
];

export default function Dashboard() {
  const navigate = useNavigate();
  const {
    user,
    protectionOn,
    analyzedCount,
    suspiciousCount,
    contacts,
    alerts,
    latestAnalysis,
    spamCallHistory,
    totalCallsChecked,
    spamCallsDetected,
    safeCallersCount,
    highRiskCallersCount,
    simulateIncomingCall,
  } = useShield();

  return (
    <div className="page-stack">
      {/* Security Status Hero + Profile */}
      <div className="dashboard-hero card">
        <div className="hero-content">
          <div className="hero-badge-row">
            <span className={`pill ${protectionOn ? 'pill-active' : 'pill-safe'}`}>
              {protectionOn ? 'Live Microphone Monitoring ON' : 'Shield Status: Protected'}
            </span>
            <span className="user-chip">
              <UserCheck size={14} />
              Welcome, {user?.name || 'Citizen'}
            </span>
          </div>

          <h2 className="hero-title">Digital Arrest &amp; Coercion Protection</h2>
          <p className="hero-subtitle">
            Monitor suspicious conversations with explicit microphone permission, run AI coercion
            risk checks, and alert trusted family members before any money is lost.
          </p>

          <div className="hero-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/monitoring')}
            >
              <Mic size={18} />
              Start Monitoring
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate('/risk-detection')}
            >
              <BrainCircuit size={18} />
              View AI Risk Analysis
            </button>
          </div>
        </div>

        <div className="hero-shield-visual" aria-hidden="true">
          <div className="shield-outer-ring">
            <div className="shield-inner-ring">
              <ShieldCheck size={56} strokeWidth={1.8} />
            </div>
          </div>
          <div className="shield-caption">
            Latest Score: <strong>{latestAnalysis?.riskScore ?? 0}/100</strong>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid-3">
        <StatCard
          title="Conversations Analyzed"
          value={analyzedCount}
          subtitle="Total text & audio checks logged"
          icon={MessageSquareText}
          tone="navy"
          actionLabel="Analyze New"
          onAction={() => navigate('/monitoring')}
        />
        <StatCard
          title="Suspicious Conversations"
          value={suspiciousCount}
          subtitle="Medium or High risk detections"
          icon={AlertTriangle}
          tone={suspiciousCount > 0 ? 'red' : 'green'}
          actionLabel="Inspect Risks"
          onAction={() => navigate('/risk-detection')}
        />
        <StatCard
          title="Trusted Contacts"
          value={contacts.length}
          subtitle="Family members ready for alerts"
          icon={Users}
          tone="blue"
          actionLabel="Manage Contacts"
          onAction={() => navigate('/contacts')}
        />
      </div>

      {/* Recent Alerts & Quick Actions + Safety Tips */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0 }}>Recent Security Alerts</h3>
            <button
              type="button"
              className="btn-link"
              onClick={() => navigate('/reports')}
            >
              View Reports <ArrowRight size={14} />
            </button>
          </div>

          {alerts.length === 0 ? (
            <p className="muted">No high-risk alerts triggered yet. You are safe.</p>
          ) : (
            <div className="alert-list">
              {alerts.slice(0, 4).map((alert) => (
                <div key={alert.id || alert._id} className="alert-item">
                  <div className="alert-item-top">
                    <strong>{alert.title}</strong>
                    <span className="badge badge-high">Score {alert.riskScore}/100</span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
                    {(alert.detectedLabels || []).join(' • ') || 'Coercion pattern flagged'}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="quick-actions-grid" style={{ marginTop: '1.25rem' }}>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/monitoring')}
            >
              <Mic size={18} />
              <span>Live Monitor</span>
            </button>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/contacts')}
            >
              <Users size={18} />
              <span>Alert Family</span>
            </button>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/reports')}
            >
              <FileText size={18} />
              <span>Incident Report</span>
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Lightbulb size={19} style={{ color: '#f59e0b' }} />
              Citizen Safety Tips
            </h3>
          </div>
          <ul className="safety-tips-list">
            {SAFETY_TIPS.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Spam Call Detection & Simulation Section */}
      <div className="card">
        <div className="card-header-row">
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <PhoneOff size={19} style={{ color: '#dc2626' }} />
              Spam Call Detection &amp; Alert System
            </h3>
            <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.86rem' }}>
              Simulated incoming-call screening (DEMO). Native Android overlay requires Android
              CallScreeningService.
            </p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => simulateIncomingCall('spam')}
            >
              <PhoneIncoming size={16} />
              Simulate Incoming Call
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => simulateIncomingCall('safe')}
            >
              Demo: Safe Caller
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => simulateIncomingCall('suspicious')}
            >
              Demo: Suspicious
            </button>
          </div>
        </div>

        <div className="grid-4" style={{ marginTop: '1rem' }}>
          <StatCard
            title="Incoming Calls Checked"
            value={totalCallsChecked}
            subtitle="Total caller lookups"
            icon={PhoneIncoming}
            tone="navy"
          />
          <StatCard
            title="Spam Calls Detected"
            value={spamCallsDetected}
            subtitle="Confirmed scam / spam"
            icon={ShieldAlert}
            tone="red"
          />
          <StatCard
            title="Safe Callers"
            value={safeCallersCount}
            subtitle="Verified low-risk numbers"
            icon={ShieldCheck}
            tone="green"
          />
          <StatCard
            title="High-Risk Callers"
            value={highRiskCallersCount}
            subtitle="Score 70+ flagged"
            icon={AlertTriangle}
            tone="red"
          />
        </div>

        <div style={{ marginTop: '1.25rem' }}>
          <div className="card-header-row">
            <h4 style={{ margin: 0 }}>Recent Spam Alerts</h4>
            <button
              type="button"
              className="btn-link"
              onClick={() => navigate('/spam-calls')}
            >
              Open Spam Call History <ArrowRight size={14} />
            </button>
          </div>
          {spamCallHistory.filter((c) => c.category !== 'Safe').length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No suspicious or spam calls detected yet.
            </p>
          ) : (
            <div className="spam-recent-list">
              {spamCallHistory
                .filter((c) => c.category !== 'Safe')
                .slice(0, 4)
                .map((call) => {
                  const badgeCls =
                    call.category === 'Spam' ? 'badge-high' : 'badge-medium';
                  return (
                    <div key={call.id} className="spam-recent-row">
                      <div>
                        <strong>{call.phoneNumber}</strong>
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          {call.timestamp ? new Date(call.timestamp).toLocaleString() : 'Just now'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className="muted" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                          Risk {call.riskScore}/100
                        </span>
                        <span className={`badge ${badgeCls}`}>{call.status}</span>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
