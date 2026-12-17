import { useState } from 'react';
import { ShieldProvider, useShield } from './context/ShieldContext';
import Navbar from './components/Navbar';
import StatusBanner from './components/StatusBanner';
import WarningModal from './components/WarningModal';
import WelcomePage from './pages/WelcomePage';
import DashboardPage from './pages/DashboardPage';
import MonitorPage from './pages/MonitorPage';
import RiskAnalysisPage from './pages/RiskAnalysisPage';
import ContactsPage from './pages/ContactsPage';
import IncidentsPage from './pages/IncidentsPage';
import EmergencyPage from './pages/EmergencyPage';

function AppShell() {
  const { user } = useShield();
  const [activePage, setActivePage] = useState('dashboard');

  const renderPage = () => {
    if (!user) return <WelcomePage />;
    switch (activePage) {
      case 'monitor':
        return <MonitorPage />;
      case 'risk':
        return <RiskAnalysisPage />;
      case 'contacts':
        return <ContactsPage />;
      case 'incidents':
        return <IncidentsPage />;
      case 'emergency':
        return <EmergencyPage />;
      case 'dashboard':
      default:
        return <DashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="app-shell">
      <Navbar activePage={activePage} onNavigate={setActivePage} />
      <main className="main-content">
        {user && <StatusBanner />}
        {renderPage()}
      </main>
      <WarningModal onNavigate={setActivePage} />
    </div>
  );
}

export default function App() {
  return (
    <ShieldProvider>
      <AppShell />
    </ShieldProvider>
  );
}
