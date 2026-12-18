import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ShieldProvider, useShield } from './context/ShieldContext';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import AlertModal from './components/AlertModal';
import SpamAlertModal from './components/SpamAlertModal';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Monitoring from './pages/Monitoring';
import RiskDetection from './pages/RiskDetection';
import SpamCallHistory from './pages/SpamCallHistory';
import TrustedContacts from './pages/TrustedContacts';
import Reports from './pages/Reports';
import About from './pages/About';

const PAGE_TITLES = {
  '/': 'Home Dashboard',
  '/monitoring': 'Live Monitoring',
  '/risk-detection': 'AI Risk Detection',
  '/spam-calls': 'Spam Call History',
  '/contacts': 'Trusted Contacts',
  '/reports': 'Report Assistance',
  '/about': 'About & Settings',
};

function ProtectedLayout() {
  const { user, activeWarning, setActiveWarning } = useShield();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const pageTitle = PAGE_TITLES[location.pathname] || 'Digital Arrest & Coercion Shield';

  return (
    <div className="dashboard-layout">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="dashboard-main">
        <Header title={pageTitle} onOpenMenu={() => setSidebarOpen(true)} />

        <main className="page-container">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/monitoring" element={<Monitoring />} />
            <Route path="/risk-detection" element={<RiskDetection />} />
            <Route path="/spam-calls" element={<SpamCallHistory />} />
            <Route path="/contacts" element={<TrustedContacts />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      {/* Live High-Risk Warning Modal */}
      <AlertModal
        isOpen={Boolean(activeWarning)}
        title={activeWarning?.title || 'High-Risk Coercion Warning'}
        message={
          activeWarning?.isVisualAlert
            ? `Suspicious face movement or expression detected (Face Risk ${activeWarning?.riskScore ?? 0}/100). Verify the caller independently and do NOT share OTPs or transfer money.`
            : `Risk Score ${activeWarning?.riskScore ?? 0}/100 detected. Do NOT transfer money, share OTPs, or stay isolated on the call.`
        }
        confirmLabel="Alert Trusted Contacts"
        cancelLabel="Dismiss"
        variant="danger"
        onConfirm={() => {
          setActiveWarning(null);
          navigate('/contacts');
        }}
        onCancel={() => setActiveWarning(null)}
      >
        {activeWarning?.reasons?.length > 0 && (
          <ul className="recommendation-list" style={{ marginTop: '0.4rem', marginBottom: '0.4rem' }}>
            {activeWarning.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {activeWarning?.detectedLabels?.length > 0 && (
          <div className="phrase-chips" style={{ marginTop: '0.5rem' }}>
            {activeWarning.detectedLabels.map((lbl) => (
              <span key={lbl} className="phrase-chip chip-high">
                {lbl}
              </span>
            ))}
          </div>
        )}
      </AlertModal>

      {/* Full-Screen Spam Call Alert Overlay */}
      <SpamAlertModal />
    </div>
  );
}

function AppRoutes() {
  const { user } = useShield();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <Register />} />
      <Route path="/*" element={<ProtectedLayout />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ShieldProvider>
        <AppRoutes />
      </ShieldProvider>
    </BrowserRouter>
  );
}
