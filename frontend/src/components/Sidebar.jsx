import { NavLink } from 'react-router-dom';
import {
  Shield,
  LayoutDashboard,
  Mic,
  BrainCircuit,
  Users,
  FileText,
  PhoneOff,
  Settings,
  LogOut,
  X,
  PhoneCall,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';

const NAV_ITEMS = [
  { to: '/', label: 'Home Dashboard', icon: LayoutDashboard, end: true },
  { to: '/monitoring', label: 'Live Monitoring', icon: Mic },
  { to: '/risk-detection', label: 'AI Risk Detection', icon: BrainCircuit },
  { to: '/spam-calls', label: 'Spam Call History', icon: PhoneOff, showSpamBadge: true },
  { to: '/contacts', label: 'Trusted Contacts', icon: Users },
  { to: '/reports', label: 'Report Assistance', icon: FileText },
  { to: '/about', label: 'About & Settings', icon: Settings },
];

export default function Sidebar({ isOpen, onClose }) {
  const { user, protectionOn, spamCallsDetected, logout } = useShield();

  return (
    <>
      {isOpen && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}

      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`} aria-label="Primary Navigation">
        <div className="sidebar-header">
          <div className="brand-lockup">
            <div className="brand-icon">
              <Shield size={22} />
            </div>
            <div>
              <div className="brand-title">Coercion Shield</div>
              <div className="brand-sub">Digital Arrest Defense</div>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-status-pill">
          <span className={`status-dot ${protectionOn ? 'dot-active' : 'dot-idle'}`} />
          <span>{protectionOn ? 'Monitoring Active' : 'Protection Ready'}</span>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, showSpamBadge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) => `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
            >
              <Icon size={18} />
              <span style={{ flex: 1 }}>{label}</span>
              {showSpamBadge && spamCallsDetected > 0 && (
                <span className="nav-red-badge">{spamCallsDetected}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <a href="tel:1930" className="helpline-box">
            <PhoneCall size={16} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>Helpline 1930</div>
              <div style={{ fontSize: '0.72rem', opacity: 0.85 }}>National Cybercrime India</div>
            </div>
          </a>

          {user && (
            <div className="sidebar-user">
              <div className="user-avatar">{(user.name || 'U').charAt(0).toUpperCase()}</div>
              <div className="user-meta">
                <div className="user-name">{user.name}</div>
                <div className="user-email">{user.email}</div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={logout}
                title="Sign out"
                aria-label="Logout"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
