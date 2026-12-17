import { useShield } from '../context/ShieldContext';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'monitor', label: 'Live Monitor' },
  { id: 'risk', label: 'Risk & Charts' },
  { id: 'contacts', label: 'Trusted Contacts' },
  { id: 'incidents', label: 'History' },
  { id: 'emergency', label: 'Emergency 1930', emergency: true }
];

export default function Navbar({ activePage, onNavigate }) {
  const { user, logout } = useShield();

  return (
    <header className="navbar">
      <div className="brand" style={{ cursor: 'pointer' }} onClick={() => onNavigate('dashboard')}>
        <div className="brand-badge">CS</div>
        <div>
          <div>Coercion Shield</div>
          <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 400 }}>
            Digital Arrest Protection PWA
          </div>
        </div>
      </div>

      {user && (
        <>
          <nav className="nav-links" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${activePage === item.id ? 'active' : ''} ${
                  item.emergency ? 'emergency' : ''
                }`}
                onClick={() => onNavigate(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {user.name}
            </span>
            <button type="button" className="btn btn-secondary" onClick={logout}>
              Logout
            </button>
          </div>
        </>
      )}
    </header>
  );
}
