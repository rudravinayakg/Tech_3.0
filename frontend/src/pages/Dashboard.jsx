import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  Mic,
  BrainCircuit,
  Users,
  FileText,
  AlertTriangle,
  MessageSquareText,
  Lightbulb,
  ArrowRight,
  UserCheck,
  Send,
  Settings,
  Power,
  Info,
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
    protectionBusy,
    protectionStatus,
    systemHealth,
    notifPermission,
    toggleProtection,
    analyzeText,
    analyzedCount,
    highRiskCount,
    mediumRiskCount,
    lowRiskCount,
    contacts,
    alerts,
    incidents,
    latestAnalysis,
  } = useShield();

  const [quickText, setQuickText] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickMsg, setQuickMsg] = useState('');
  const [toggleError, setToggleError] = useState('');

  const handleToggleProtection = async () => {
    setToggleError('');
    try {
      await toggleProtection(!protectionOn);
    } catch (err) {
      setToggleError(err.message || 'Could not update protection state.');
    }
  };

  const handleQuickAnalyze = async (e) => {
    e.preventDefault();
    if (!quickText.trim()) return;
    setQuickBusy(true);
    setQuickMsg('');
    setToggleError('');
    try {
      const res = await analyzeText(quickText.trim(), 'text_input');
      setQuickMsg(
        `Analyzed: ${res.analysis.riskLevel} Risk (${res.analysis.riskScore}/100) — Incident saved to history.`
      );
      setQuickText('');
    } catch (err) {
      setToggleError(err.message || 'Analysis failed.');
    } finally {
      setQuickBusy(false);
    }
  };

  const statusTone =
    protectionStatus === 'Service Unavailable'
      ? 'pill-active'
      : protectionStatus === 'Protection Active'
      ? 'pill-safe'
      : protectionStatus === 'Permission Required'
      ? 'pill-info'
      : 'pill-idle';

  return (
    <div className="page-stack">
      {/* A. Prominent ON/OFF Protection Toggle & Live Service Status */}
      <div className="dashboard-hero card">
        <div className="hero-content">
          <div className="hero-badge-row">
            <span className={`pill ${statusTone}`} data-testid="protection-status-badge">
              {protectionStatus}
            </span>
            <span className="user-chip">
              <UserCheck size={14} />
              Welcome, {user?.name || 'Citizen'}
            </span>
          </div>

          <h2 className="hero-title">Digital Arrest &amp; Coercion Shield</h2>
          <p className="hero-subtitle">
            {protectionOn
              ? 'Protection is ON: real-time monitoring workflows, browser notifications (when permitted), and incident reporting are enabled while this web app is open.'
              : 'Protection is OFF: active monitoring and automatic incident capture are stopped. Existing reports stay safe, and manual text/audio checks remain available.'}
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.65rem',
              alignItems: 'center',
              marginBottom: '1rem',
            }}
          >
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              AI Engine:{' '}
              <strong>
                {!systemHealth.checked
                  ? 'Checking...'
                  : systemHealth.aiServiceReachable
                  ? 'Connected'
                  : 'Service Unavailable'}
              </strong>
            </span>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Notifications:{' '}
              <strong style={{ textTransform: 'capitalize' }}>{notifPermission}</strong>
            </span>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Audio STT:{' '}
              <strong>
                {systemHealth.whisperAvailable ? 'Local Whisper + Browser' : 'Browser Speech'}
              </strong>
            </span>
          </div>

          {toggleError && (
            <div className="alert-inline alert-error" style={{ marginBottom: '0.85rem' }}>
              {toggleError}
            </div>
          )}

          <div className="hero-actions">
            <button
              type="button"
              id="protection-toggle-btn"
              className={`btn ${protectionOn ? 'btn-danger' : 'btn-primary'}`}
              disabled={protectionBusy}
              onClick={handleToggleProtection}
            >
              <Power size={18} />
              {protectionBusy
                ? 'Updating...'
                : protectionOn
                ? 'Turn Protection OFF'
                : 'Turn Protection ON'}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate('/monitoring')}
            >
              <Mic size={18} />
              Live Mic &amp; Audio Upload
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => navigate('/reports')}
            >
              <FileText size={18} />
              Incident Reports (PDF)
            </button>
          </div>
        </div>

        <div className="hero-shield-visual" aria-hidden="true">
          <div className="shield-outer-ring">
            <div className="shield-inner-ring">
              {protectionStatus === 'Service Unavailable' ? (
                <ShieldAlert size={56} strokeWidth={1.8} />
              ) : protectionOn ? (
                <ShieldCheck size={56} strokeWidth={1.8} />
              ) : (
                <ShieldOff size={56} strokeWidth={1.8} />
              )}
            </div>
          </div>
          <div className="shield-caption">
            Latest Score: <strong>{latestAnalysis?.riskScore ?? 0}/100</strong>
          </div>
        </div>
      </div>

      {/* B. Threat Overview KPIs (Total, High, Medium, Low) */}
      <div className="grid-4">
        <StatCard
          title="Total Incidents"
          value={analyzedCount}
          subtitle="Saved text & audio checks"
          icon={MessageSquareText}
          tone="navy"
          actionLabel="View History"
          onAction={() => navigate('/reports')}
        />
        <StatCard
          title="High-Risk Threats"
          value={highRiskCount}
          subtitle="Immediate warning alerts"
          icon={ShieldAlert}
          tone={highRiskCount > 0 ? 'red' : 'green'}
          actionLabel="Inspect High Risk"
          onAction={() => navigate('/reports')}
        />
        <StatCard
          title="Medium-Risk Cautions"
          value={mediumRiskCount}
          subtitle="Verify caller independently"
          icon={AlertTriangle}
          tone={mediumRiskCount > 0 ? 'orange' : 'blue'}
          actionLabel="Review Details"
          onAction={() => navigate('/reports')}
        />
        <StatCard
          title="Low-Risk / Safe"
          value={lowRiskCount}
          subtitle={`${contacts.length} trusted contact(s) set`}
          icon={ShieldCheck}
          tone="green"
          actionLabel="Trusted Contacts"
          onAction={() => navigate('/contacts')}
        />
      </div>

      {/* C. Quick Manual Analysis + D. Recent Security Alerts */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BrainCircuit size={19} style={{ color: '#2563eb' }} />
              Quick Manual Scam Check
            </h3>
            <button
              type="button"
              className="btn-link"
              onClick={() => navigate('/risk-detection')}
            >
              Full Analyzer <ArrowRight size={14} />
            </button>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Paste any suspicious call transcript, WhatsApp message, or SMS even when Protection is
            OFF.
          </p>

          <form onSubmit={handleQuickAnalyze}>
            <textarea
              id="dashboard-quick-text"
              className="textarea"
              placeholder="Paste suspicious text here (e.g., I am calling from CBI...)"
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
            />
            {quickMsg && (
              <div className="alert-inline alert-success" style={{ marginTop: '0.65rem' }}>
                {quickMsg}
              </div>
            )}
            <div className="row-actions" style={{ marginTop: '0.75rem' }}>
              <button type="submit" className="btn btn-primary" disabled={quickBusy || !quickText.trim()}>
                <Send size={16} />
                {quickBusy ? 'Analyzing...' : 'Analyze Message'}
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => navigate('/monitoring')}
              >
                <Mic size={16} />
                Upload Audio / Mic
              </button>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0 }}>Recent Security Alerts &amp; Incidents</h3>
            <button
              type="button"
              className="btn-link"
              onClick={() => navigate('/reports')}
            >
              Open Reports <ArrowRight size={14} />
            </button>
          </div>

          {alerts.length === 0 && incidents.length === 0 ? (
            <p className="muted">No incidents or high-risk alerts recorded yet.</p>
          ) : (
            <div className="alert-list">
              {(alerts.length > 0 ? alerts : incidents).slice(0, 4).map((item, idx) => (
                <div key={item.alertId || item.id || item._id || `recent-${idx}`} className="alert-item">
                  <div className="alert-item-top">
                    <strong>{item.title || item.source || 'Analyzed Conversation'}</strong>
                    <span
                      className={`badge ${
                        String(item.riskLevel).toUpperCase() === 'HIGH'
                          ? 'badge-high'
                          : String(item.riskLevel).toUpperCase() === 'MEDIUM'
                          ? 'badge-medium'
                          : 'badge-low'
                      }`}
                    >
                      {String(item.riskLevel || 'LOW').toUpperCase()} • {item.riskScore}/100
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
                    {(item.detectedLabels || item.evidence || []).slice(0, 4).join(' • ') ||
                      item.summary ||
                      item.transcript}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="quick-actions-grid" style={{ marginTop: '1.15rem' }}>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/contacts')}
            >
              <Users size={18} />
              <span>Trusted Contacts</span>
            </button>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/reports')}
            >
              <FileText size={18} />
              <span>PDF Reports</span>
            </button>
            <button
              type="button"
              className="quick-action-tile"
              onClick={() => navigate('/about')}
            >
              <Settings size={18} />
              <span>Privacy Settings</span>
            </button>
          </div>
        </div>
      </div>

      {/* E. Safety Guidance & F. Web Architecture Boundaries */}
      <div className="grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Lightbulb size={19} style={{ color: '#f59e0b' }} />
            Citizen Safety Guidance
          </h3>
          <ul className="safety-tips-list">
            {SAFETY_TIPS.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Info size={19} style={{ color: '#2563eb' }} />
            Web Protection Boundaries
          </h3>
          <ul className="safety-tips-list">
            <li>
              <strong>Works Fully Today:</strong> Contextual text scam detection, audio upload
              Whisper STT, incident persistence in MongoDB, and PDF report exports.
            </li>
            <li>
              <strong>Works While App Is Open:</strong> Explicit microphone capture and real-time
              Socket.IO alert banners.
            </li>
            <li>
              <strong>Requires Browser Permission:</strong> Microphone (`getUserMedia`) and desktop
              notifications (`Notification.requestPermission`).
            </li>
            <li>
              <strong>Requires Future Native Android App:</strong> Background call listening, two-way
              cellular audio access, and telecom `CallScreeningService` blocking.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
