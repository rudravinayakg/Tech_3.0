import { useState } from 'react';
import { api } from '../services/api';
import { useShield } from '../context/ShieldContext';

export default function WelcomePage() {
  const { saveAuth } = useShield();
  const [mode, setMode] = useState('register');
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await api.register(form)
          : await api.login({ email: form.email, password: form.password });
      saveAuth(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickStart = async () => {
    setError('');
    setLoading(true);
    const demoEmail = `demo_${Date.now()}@coercionshield.dev`;
    try {
      const data = await api.register({
        name: 'Hackathon Reviewer',
        email: demoEmail,
        password: 'DemoUser123',
        phone: '+919876543210'
      });
      saveAuth(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '940px', margin: '1.5rem auto' }}>
      <div className="grid-2">
        <div className="card">
          <span className="badge badge-medium">Hackathon MVP • PWA</span>
          <h1 style={{ marginTop: '0.75rem', marginBottom: '0.6rem', fontSize: '1.85rem' }}>
            Coercion Shield
          </h1>
          <p className="muted" style={{ lineHeight: 1.6 }}>
            AI-powered protection against <strong>Digital Arrest Scams</strong>, fake{' '}
            <strong>Police / CBI / ED</strong> impersonation, OTP phishing, and psychological coercion.
          </p>

          <ul style={{ lineHeight: 1.75, paddingLeft: '1.2rem', color: '#cbd5e1' }}>
            <li>User-controlled Protection ON/OFF & explicit microphone monitoring</li>
            <li>Paste suspicious WhatsApp / SMS messages or upload call recordings</li>
            <li>Context-aware NLP & heuristic Risk Score (0–100) + Confidence charts</li>
            <li>Trusted family contact alerts & Cybercrime 1930 quick action</li>
          </ul>

          <div
            style={{
              marginTop: '1rem',
              padding: '0.75rem',
              background: 'rgba(56, 189, 248, 0.08)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              borderRadius: '10px',
              fontSize: '0.84rem',
              color: '#bae6fd'
            }}
          >
            <strong>Privacy & Browser Scope:</strong> Browser PWAs do not intercept cellular calls or
            read private WhatsApp/SMS databases. All microphone capture and emergency notifications require
            your explicit permission.
          </div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
            <button
              type="button"
              className={`btn ${mode === 'register' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setMode('register')}
            >
              Create Account
            </button>
            <button
              type="button"
              className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setMode('login')}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="field-group">
                <label>Full Name</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Aarav Sharma"
                />
              </div>
            )}

            <div className="field-group">
              <label>Email</label>
              <input
                className="input"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@example.com"
              />
            </div>

            <div className="field-group">
              <label>Password</label>
              <input
                className="input"
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="Minimum 6 characters"
              />
            </div>

            {mode === 'register' && (
              <div className="field-group">
                <label>Phone (Optional)</label>
                <input
                  className="input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 9876543210"
                />
              </div>
            )}

            {error && (
              <p style={{ color: '#f87171', fontSize: '0.88rem', marginBottom: '0.8rem' }}>{error}</p>
            )}

            <div className="row-actions">
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Please wait...' : mode === 'register' ? 'Register & Enter' : 'Sign In'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loading}
                onClick={handleDemoQuickStart}
              >
                One-Click Demo Account
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
