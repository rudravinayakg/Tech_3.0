import { useEffect, useState } from 'react';
import {
  Shield,
  Lock,
  Mic,
  Bell,
  LogOut,
  Trash2,
  CheckCircle2,
  Info,
  Power,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';

export default function About() {
  const {
    user,
    isDemoMode,
    protectionOn,
    protectionStatus,
    toggleProtection,
    notifPermission,
    enableNotifications,
    privacySettings,
    updatePrivacyPreferences,
    clearLocalDemoData,
    logout,
  } = useShield();

  const [micPermission, setMicPermission] = useState('unknown');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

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

  const handleTogglePref = async (key, value) => {
    setError('');
    try {
      await updatePrivacyPreferences({ [key]: value });
      setMsg('Preferences saved securely.');
      setTimeout(() => setMsg(''), 2500);
    } catch (err) {
      setError(err.message || 'Could not update preference.');
    }
  };

  const handleEnableNotifications = async () => {
    const result = await enableNotifications();
    if (result === 'denied') {
      setError('Browser notifications are blocked in browser site settings.');
    } else if (result === 'unsupported') {
      setError('Desktop Notification API is not supported in this browser.');
    } else {
      setMsg('Browser notifications permission granted.');
    }
  };

  const handleClearData = () => {
    clearLocalDemoData();
    setMsg('Local browser cache cleared (MongoDB incident history preserved).');
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <div className="page-stack">
      <div className="grid-2">
        {/* Capabilities & Honest Platform Scope */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Shield size={20} style={{ color: '#2563eb' }} />
            About Coercion Shield
          </h3>
          <p style={{ lineHeight: 1.6 }}>
            <strong>Coercion Shield</strong> protects users from fake Police/CBI/ED officers,
            digital arrest threats, fake bank verification, OTP theft, and psychological coercion.
          </p>
          <p className="muted" style={{ lineHeight: 1.6 }}>
            Account Mode: <strong>{isDemoMode ? 'Offline Demo Session' : 'Connected (MongoDB + AI Engine)'}</strong>
            <br />
            Protection State: <strong>{protectionStatus}</strong>
          </p>

          <div className="section-label" style={{ marginTop: '1rem' }}>
            Supported Capabilities vs Platform Limits
          </div>
          <ul className="safety-tips-list">
            <li>
              <strong>Works Fully:</strong> Text &amp; Hinglish coercion analysis, audio upload STT,
              persisted MongoDB incident history, and downloadable PDF reports.
            </li>
            <li>
              <strong>Requires App Open + Permissions:</strong> Live microphone capture and desktop
              browser notifications.
            </li>
            <li>
              <strong>Not Possible in Web Browser:</strong> Silent background call recording, access
              to cellular voice call streams, SMS/WhatsApp database access, or dialer call blocking
              (planned for a future native Android companion app).
            </li>
          </ul>
        </div>

        {/* Persisted Privacy, Protection & Permission Settings */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Lock size={20} style={{ color: '#2563eb' }} />
            Protection, Privacy &amp; Permissions
          </h3>

          <div className="setting-item">
            <div>
              <strong>Protection Master Switch</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Persisted in your user account across refreshes and logins.
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${protectionOn ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => toggleProtection(!protectionOn)}
            >
              <Power size={14} />
              {protectionOn ? 'ON (Click to Disable)' : 'OFF (Click to Enable)'}
            </button>
          </div>

          <div className="setting-item">
            <div>
              <strong>Save Analyzed Transcripts in Database</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                When unchecked, MongoDB stores risk scores and redacts raw conversation text.
              </div>
            </div>
            <input
              id="pref-save-transcripts"
              type="checkbox"
              checked={privacySettings.saveTranscripts}
              onChange={(e) => handleTogglePref('saveTranscripts', e.target.checked)}
            />
          </div>

          <div className="setting-item">
            <div>
              <strong>High-Risk Browser Alerts</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Display desktop notifications when high-risk scams are detected (status:{' '}
                <strong style={{ textTransform: 'capitalize' }}>{notifPermission}</strong>).
              </div>
            </div>
            <div className="row-actions">
              {notifPermission !== 'granted' && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleEnableNotifications}
                >
                  <Bell size={14} />
                  Allow Alerts
                </button>
              )}
              <input
                id="pref-notifications"
                type="checkbox"
                checked={privacySettings.notificationsEnabled}
                onChange={(e) => handleTogglePref('notificationsEnabled', e.target.checked)}
              />
            </div>
          </div>

          <div className="setting-item">
            <div>
              <strong>Explicit Consent Before Notifying Contacts</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Always enforced. No incident transcripts are shared without confirmation.
              </div>
            </div>
            <input type="checkbox" checked={true} disabled title="Enforced by security policy" />
          </div>

          <div className="mic-permission-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Mic size={17} style={{ color: '#2563eb' }} />
              Microphone Permission Status:{' '}
              <span style={{ textTransform: 'capitalize', color: '#1d4ed8' }}>{micPermission}</span>
            </div>
            <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
              <Info size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              Microphone recording occurs only when Protection is ON and you explicitly click Start
              Monitoring.
            </p>
          </div>

          {error && (
            <div className="alert-inline alert-error" style={{ marginTop: '0.85rem' }}>
              {error}
            </div>
          )}
          {msg && (
            <div className="alert-inline alert-success" style={{ marginTop: '0.85rem' }}>
              <CheckCircle2 size={16} />
              <span>{msg}</span>
            </div>
          )}

          <div className="row-actions" style={{ marginTop: '1.25rem' }}>
            <button type="button" className="btn btn-outline" onClick={handleClearData}>
              <Trash2 size={16} />
              Clear Local Cache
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
