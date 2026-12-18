import { useNavigate } from 'react-router-dom';
import { Menu, ShieldCheck, ShieldAlert, Radio, Bell } from 'lucide-react';
import { useShield } from '../context/ShieldContext';

export default function Header({ title, onOpenMenu }) {
  const { protectionStatus, isDemoMode, latestAnalysis, spamCallsDetected } = useShield();
  const navigate = useNavigate();
  const isHighRisk = latestAnalysis?.riskLevel === 'HIGH';

  const statusPillClass =
    protectionStatus === 'Service Unavailable' || isHighRisk
      ? 'pill-active'
      : protectionStatus === 'Protection Active'
      ? 'pill-safe'
      : protectionStatus === 'Permission Required'
      ? 'pill-info'
      : 'pill-idle';

  return (
    <header className="top-header">
      <div className="header-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={22} />
        </button>
        <div>
          <h1 className="page-title">{title}</h1>
        </div>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="bell-notif-btn"
          onClick={() => navigate('/spam-calls')}
          title="Caller Risk Demo History"
          aria-label={`Spam call alerts: ${spamCallsDetected}`}
        >
          <Bell size={18} />
          {spamCallsDetected > 0 && <span className="bell-badge">{spamCallsDetected}</span>}
        </button>

        {isDemoMode && (
          <span className="pill pill-info" title="Running with local demonstration data">
            Demo Mode
          </span>
        )}

        <span className={`pill ${statusPillClass}`}>
          {isHighRisk ? (
            <>
              <ShieldAlert size={14} />
              Last Check: High Risk
            </>
          ) : protectionStatus === 'Protection Active' ? (
            <>
              <Radio size={14} className="pulse-icon" />
              Protection Active
            </>
          ) : (
            <>
              <ShieldCheck size={14} />
              {protectionStatus}
            </>
          )}
        </span>
      </div>
    </header>
  );
}
