import { useEffect, useState } from 'react';
import {
  Shield,
  Lock,
  Mic,
  Users,
  LogOut,
  Trash2,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';

export default function About() {
  const { user, isDemoMode, privacySettings, setPrivacySettings, clearLocalDemoData, logout } =
    useShield();

  const [micPermission, setMicPermission] = useState('unknown');
  const [clearedMsg, setClearedMsg] = useState('');

  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' })
        .then((status) => {
          setMicPermission(status.state);
          status.onchange = () => setMicPermission(status.state);
        })
        .catch(() => setMicPermission('prompt'));
    }
  }, []);

  const handleClearData = () => {
    clearLocalDemoData();
    setClearedMsg('Local demo incidents and contacts cleared.');
    setTimeout(() => setClearedMsg(''), 3000);
  };

  return (
    <div className="page-stack">
      <div className="grid-2">
        {/* Project Information */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Shield size={20} style={{ color: '#2563eb' }} />
            About Digital Arrest &amp; Coercion Shield
          </h3>
          <p style={{ lineHeight: 1.6 }}>
            <strong>Digital Arrest &amp; Coercion Shield</strong> is a national-level hackathon
            citizen-safety application designed to protect people from fake Police/CBI/ED threats,
            digital arrest scams, online blackmail, and urgent financial coercion.
          </p>
          <p className="muted" style={{ lineHeight: 1.6 }}>
            Current Mode:{' '}
            <strong>{isDemoMode ? 'Standalone Frontend Demo Mode' : 'Backend Connected'}</strong>
          </p>

          <div className="team-box">
            <div className="section-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Users size={15} />
              4-Member Hackathon Integration Architecture
            </div>
            <ul className="team-list">
              <li>
                <strong>Member 1 (Frontend):</strong> React + Vite UI, Live Monitoring, Risk UI,
                Trusted Contacts, Reports
              </li>
              <li>
                <strong>Member 2 (Backend):</strong> Node.js, Express, MongoDB &amp; Socket.IO APIs (
                <code>src/services/api.js</code>)
              </li>
              <li>
                <strong>Member 3 (AI/ML):</strong> Speech-to-Text &amp; Coercion Risk Scoring (
                <code>src/services/riskService.js</code>)
              </li>
              <li>
                <strong>Member 4 (Alerts &amp; Security):</strong> Emergency SMS/WhatsApp Gateway (
                <code>src/services/contactService.js</code>)
              </li>
            </ul>
          </div>
        </div>

        {/* Privacy & Microphone Settings */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Lock size={20} style={{ color: '#2563eb' }} />
            Privacy &amp; Security Settings
          </h3>

          <div className="setting-item">
            <div>
              <strong>Store Local Incident History</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Keep analyzed demo transcripts in browser storage for report generation.
              </div>
            </div>
            <input
              type="checkbox"
              checked={privacySettings.storeLocalHistory}
              onChange={(e) =>
                setPrivacySettings((prev) => ({
                  ...prev,
                  storeLocalHistory: e.target.checked,
                }))
              }
            />
          </div>

          <div className="setting-item">
            <div>
              <strong>Mandatory Emergency Confirmation</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Always require explicit confirmation popup before alerting trusted contacts.
              </div>
            </div>
            <input type="checkbox" checked={true} disabled title="Enforced for user safety" />
          </div>

          <div className="mic-permission-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Mic size={17} style={{ color: '#2563eb' }} />
              Microphone Permission Status:{' '}
              <span style={{ textTransform: 'capitalize', color: '#1d4ed8' }}>{micPermission}</span>
            </div>
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
              <Info size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              Microphone access is strictly permission-based via the browser MediaDevices API. No
              hidden background recording ever occurs.
            </p>
          </div>

          {clearedMsg && (
            <div className="alert-inline alert-success" style={{ marginTop: '0.85rem' }}>
              <CheckCircle2 size={16} />
              <span>{clearedMsg}</span>
            </div>
          )}

          <div className="row-actions" style={{ marginTop: '1.25rem' }}>
            <button type="button" className="btn btn-outline" onClick={handleClearData}>
              <Trash2 size={16} />
              Clear Local Demo Data
            </button>
            <button type="button" className="btn btn-danger" onClick={logout}>
              <LogOut size={16} />
              Logout ({user?.name || 'User'})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
