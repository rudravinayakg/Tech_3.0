import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ShieldAlert, PhoneIncoming, Flag, Eye, X, CheckCircle2 } from 'lucide-react';
import { useShield } from '../context/ShieldContext';

export default function SpamAlertModal() {
  const { activeSpamAlert, dismissSpamAlert, reportSpamNumber } = useShield();
  const navigate = useNavigate();
  const [reporting, setReporting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState('');

  if (!activeSpamAlert) return null;

  const isHighRisk = activeSpamAlert.riskScore >= 70 || activeSpamAlert.category === 'Spam';

  const handleReport = async () => {
    setReporting(true);
    setReportFeedback('');
    try {
      const res = await reportSpamNumber(activeSpamAlert);
      setReportFeedback(res.message || 'Number reported.');
    } finally {
      setReporting(false);
    }
  };

  const handleViewDetails = () => {
    dismissSpamAlert();
    navigate('/spam-calls');
  };

  return (
    <div className="spam-overlay" role="alertdialog" aria-modal="true" aria-labelledby="spam-alert-title">
      <div className="spam-alert-screen">
        <div className="spam-alert-topbar">
          <div className="spam-brand-pill">
            <ShieldAlert size={16} />
            <span>Digital Shield</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {activeSpamAlert.isDemo && <span className="spam-live-demo-badge">LIVE ALERT DEMO</span>}
            <button
              type="button"
              className="spam-close-x"
              onClick={dismissSpamAlert}
              aria-label="Dismiss Alert"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="spam-pulse-symbol" aria-hidden="true">
          <div className="spam-pulse-ring">
            <AlertTriangle size={46} />
          </div>
        </div>

        <h2 id="spam-alert-title" className="spam-main-heading">
          WARNING! SPAM CALL DETECTED
        </h2>
        <div className="spam-sub-role">Potential Scam Caller</div>

        <div className="spam-caller-number">
          <PhoneIncoming size={24} />
          <span>{activeSpamAlert.phoneNumber}</span>
        </div>
        {activeSpamAlert.callerName && (
          <div className="spam-caller-name">{activeSpamAlert.callerName}</div>
        )}

        <div className="spam-score-strip">
          <span className={`spam-status-tag ${isHighRisk ? 'tag-high' : 'tag-med'}`}>
            {activeSpamAlert.status || (isHighRisk ? 'HIGH RISK' : 'SUSPICIOUS')}
          </span>
          <span className="spam-score-big">{activeSpamAlert.riskScore}/100</span>
        </div>

        <div className="spam-red-banner">
          <ShieldAlert size={20} style={{ flexShrink: 0 }} />
          <span>
            This number has been identified as potentially suspicious. Do not share OTP, bank
            details or personal information.
          </span>
        </div>

        {activeSpamAlert.reason && (
          <div className="spam-reason-note">
            <strong>Reason:</strong> {activeSpamAlert.reason}
          </div>
        )}

        {reportFeedback && (
          <div className="spam-report-ok">
            <CheckCircle2 size={16} />
            <span>{reportFeedback}</span>
          </div>
        )}

        <div className="spam-action-row">
          <button type="button" className="btn btn-outline" onClick={handleViewDetails}>
            <Eye size={16} />
            View Caller Details
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={reporting || activeSpamAlert.reported}
            onClick={handleReport}
          >
            <Flag size={16} />
            {activeSpamAlert.reported
              ? 'Reported'
              : reporting
              ? 'Reporting...'
              : 'Report Number'}
          </button>
          <button type="button" className="btn spam-dismiss-btn" onClick={dismissSpamAlert}>
            Dismiss Alert
          </button>
        </div>

        <p className="spam-platform-note">
          Illustrative simulated spam-call warning. Native Android incoming-call overlay requires
          Android CallScreeningService integration.
        </p>
      </div>
    </div>
  );
}
