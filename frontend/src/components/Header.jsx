import { Menu, ShieldCheck, ShieldAlert, Radio } from 'lucide-react';
import { useShield } from '../context/ShieldContext';

export default function Header({ title, onOpenMenu }) {
  const { protectionOn, isDemoMode, latestAnalysis } = useShield();
  const isHighRisk = latestAnalysis?.riskLevel === 'HIGH';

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
        {isDemoMode && (
          <span className="pill pill-info" title="Running with local demonstration data">
            Demo Mode
          </span>
        )}

        <span className={`pill ${protectionOn ? 'pill-active' : 'pill-safe'}`}>
          {protectionOn ? (
            <>
              <Radio size={14} className="pulse-icon" />
              Mic Monitoring ON
            </>
          ) : isHighRisk ? (
            <>
              <ShieldAlert size={14} />
              Last Check: High Risk
            </>
          ) : (
            <>
              <ShieldCheck size={14} />
              Shield Active
            </>
          )}
        </span>
      </div>
    </header>
  );
}
