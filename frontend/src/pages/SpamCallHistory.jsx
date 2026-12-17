import { useMemo, useState } from 'react';
import {
  PhoneIncoming,
  PhoneOff,
  Search,
  Flag,
  Volume2,
  VolumeX,
  Info,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';

const FILTER_TABS = ['All', 'Safe', 'Suspicious', 'Spam'];

export default function SpamCallHistory() {
  const {
    spamCallHistory,
    spamSoundEnabled,
    setSpamSoundEnabled,
    simulateIncomingCall,
    checkCaller,
    reportSpamNumber,
  } = useShield();

  const [phoneInput, setPhoneInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [checking, setChecking] = useState(false);
  const [lookupMsg, setLookupMsg] = useState('');
  const [error, setError] = useState('');

  const filteredCalls = useMemo(() => {
    return spamCallHistory.filter((call) => {
      const matchesFilter = activeFilter === 'All' || call.category === activeFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (call.phoneNumber || '').toLowerCase().includes(q) ||
        (call.callerName || '').toLowerCase().includes(q) ||
        (call.reason || '').toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [spamCallHistory, activeFilter, searchQuery]);

  const handleCheckNumber = async (e) => {
    e.preventDefault();
    if (!phoneInput.trim() || phoneInput.replace(/\D/g, '').length < 6) {
      setError('Please enter a valid phone number to check.');
      return;
    }
    setError('');
    setLookupMsg('');
    setChecking(true);
    try {
      const res = await checkCaller(phoneInput);
      setLookupMsg(
        `Checked ${res.phoneNumber}: ${res.category} (Risk Score ${res.riskScore}/100).`
      );
      setPhoneInput('');
    } catch (err) {
      setError(err.message || 'Caller check failed.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="page-stack">
      {/* Platform Limitation & Android Native Architecture Notice */}
      <div className="notice-banner">
        <Info size={18} style={{ flexShrink: 0 }} />
        <div>
          <strong>Web &amp; Mobile Architecture Note:</strong> A browser-based React app cannot
          read incoming cellular calls from the native dialer or draw over another app&apos;s call
          screen. Use the <strong>Simulate Incoming Call (DEMO)</strong> controls below to test
          real-time alerts; production Android builds integrate with Android{' '}
          <code>CallScreeningService</code>.
        </div>
      </div>

      <div className="grid-2">
        {/* Simulate Incoming Call Card */}
        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <PhoneIncoming size={19} style={{ color: '#dc2626' }} />
              Simulate Incoming Call (DEMO)
            </h3>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setSpamSoundEnabled((prev) => !prev)}
              title="Toggle optional alert sound"
            >
              {spamSoundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {spamSoundEnabled ? 'Sound ON' : 'Sound OFF'}
            </button>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Test how the app classifies incoming calls and triggers the full-screen spam alert.
          </p>

          <div className="row-actions">
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => simulateIncomingCall('spam')}
            >
              <PhoneIncoming size={16} />
              Simulate Incoming Call (Case 3: Spam)
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => simulateIncomingCall('suspicious')}
            >
              Case 2: Suspicious Caller
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => simulateIncomingCall('safe')}
            >
              Case 1: Safe Caller
            </button>
          </div>
        </div>

        {/* Manual Caller Lookup */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <PhoneOff size={19} style={{ color: '#1d4ed8' }} />
            Check Caller Risk
          </h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Enter a phone number to check its spam score and classification.
          </p>

          <form onSubmit={handleCheckNumber} noValidate>
            <div className="inline-form-row">
              <input
                type="tel"
                className="input"
                placeholder="+91 99104 88321"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={checking}>
                {checking ? 'Checking...' : 'Check Number'}
              </button>
            </div>
          </form>

          {error && (
            <div className="alert-inline alert-error" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              {error}
            </div>
          )}
          {lookupMsg && (
            <div className="alert-inline alert-success" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
              <CheckCircle2 size={16} />
              <span>{lookupMsg}</span>
            </div>
          )}
        </div>
      </div>

      {/* Spam Call History List */}
      <div className="card">
        <div className="card-header-row">
          <h3 style={{ margin: 0 }}>Spam Call History ({filteredCalls.length})</h3>
          <div className="filter-tabs" role="tablist" aria-label="Filter calls by category">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeFilter === tab}
                className={`filter-tab ${activeFilter === tab ? 'filter-tab-active' : ''}`}
                onClick={() => setActiveFilter(tab)}
              >
                {tab === 'All' ? 'All Calls' : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="input-with-icon" style={{ marginBottom: '1rem' }}>
          <Search size={16} className="input-icon" />
          <input
            type="text"
            className="input input-padded"
            placeholder="Search by phone number, caller name, or reason..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {filteredCalls.length === 0 ? (
          <p className="muted">No call records match your current filter.</p>
        ) : (
          <div className="spam-history-list">
            {filteredCalls.map((call) => {
              const badgeClass =
                call.category === 'Spam'
                  ? 'badge-high'
                  : call.category === 'Suspicious'
                  ? 'badge-medium'
                  : 'badge-low';
              const Icon =
                call.category === 'Spam'
                  ? ShieldAlert
                  : call.category === 'Suspicious'
                  ? AlertTriangle
                  : ShieldCheck;

              return (
                <div key={call.id} className="spam-history-item">
                  <div className="spam-history-main">
                    <div className="spam-history-top">
                      <Icon
                        size={19}
                        className={
                          call.category === 'Spam'
                            ? 'risk-icon-high'
                            : call.category === 'Suspicious'
                            ? 'risk-icon-medium'
                            : 'risk-icon-low'
                        }
                      />
                      <strong>{call.phoneNumber}</strong>
                      {call.callerName && <span className="muted">• {call.callerName}</span>}
                      {call.isDemo && <span className="pill pill-info">DEMO</span>}
                    </div>
                    <div className="muted" style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
                      {call.reason}
                    </div>
                    <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.25rem' }}>
                      {call.timestamp ? new Date(call.timestamp).toLocaleString() : 'Just now'}
                    </div>
                  </div>

                  <div className="spam-history-actions">
                    <div style={{ textAlign: 'right' }}>
                      <span className={`badge ${badgeClass}`}>
                        {call.category} • {call.riskScore}/100
                      </span>
                    </div>
                    {call.category !== 'Safe' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={call.reported}
                        onClick={() => reportSpamNumber(call)}
                      >
                        <Flag size={14} />
                        {call.reported ? 'Reported' : 'Report'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
