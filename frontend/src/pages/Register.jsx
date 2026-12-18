import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff, Lock, Mail, User, Phone, ArrowRight, Sparkles } from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { createDemoSession, IS_DEMO_DEPLOYMENT, registerUser } from '../services/authService';

export default function Register() {
  const { saveAuth } = useShield();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const validate = () => {
    if (!form.name.trim() || form.name.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!form.password || form.password.length < 6) {
      return 'Password must be at least 6 characters long.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (IS_DEMO_DEPLOYMENT) {
      setError('Account creation is unavailable in this preview. Use Demo Login to continue.');
      return;
    }
    const validationErr = validate();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError('');
    setLoading(true);
    try {
      const authData = await registerUser(form);
      saveAuth(authData);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    saveAuth(createDemoSession());
    navigate('/');
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-hero">
          <div className="auth-brand">
            <div className="auth-logo">
              <Shield size={28} />
            </div>
            <div>
              <div className="auth-brand-name">Digital Arrest &amp; Coercion Shield</div>
              <div className="auth-brand-tag">Citizen Cyber-Safety Prototype</div>
            </div>
          </div>

          <h1 className="auth-headline">Stay safe before scammers isolate or pressure you.</h1>
          <p className="auth-desc">
            Create your local or connected citizen profile to configure trusted family contacts,
            monitor suspicious conversations, and preserve evidence.
          </p>

          <div className="auth-privacy-note">
            <strong>Privacy First:</strong> We never record in the background or share your data
            without your explicit action.
          </div>
        </div>

        <div className="card auth-card">
          <div className="auth-tabs">
            <Link to="/login" className="auth-tab">
              Sign In
            </Link>
            <span className="auth-tab auth-tab-active">Create Account</span>
          </div>

          <h2 style={{ margin: '0 0 0.35rem' }}>Create Citizen Account</h2>
          <p className="muted" style={{ marginTop: 0, marginBottom: '1.25rem' }}>
            {IS_DEMO_DEPLOYMENT
              ? 'Create a citizen account to configure your protection profile.'
              : 'Set up your Digital Arrest &amp; Coercion Shield profile.'}
          </p>

          {IS_DEMO_DEPLOYMENT && (
            <div className="alert-inline alert-info">
              Account creation is unavailable here. Details entered below are not sent or saved;
              use Demo Login to explore the preview.
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label htmlFor="reg-name">Full Name</label>
              <div className="input-with-icon">
                <User size={17} className="input-icon" />
                <input
                  id="reg-name"
                  type="text"
                  className="input input-padded"
                  placeholder="Aarav Sharma"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="reg-email">Email Address</label>
              <div className="input-with-icon">
                <Mail size={17} className="input-icon" />
                <input
                  id="reg-email"
                  type="email"
                  className="input input-padded"
                  placeholder="aarav@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="reg-phone">Phone Number (Optional)</label>
              <div className="input-with-icon">
                <Phone size={17} className="input-icon" />
                <input
                  id="reg-phone"
                  type="tel"
                  className="input input-padded"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="reg-password">Password</label>
              <div className="input-with-icon">
                <Lock size={17} className="input-icon" />
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input input-padded input-padded-right"
                  placeholder="Minimum 6 characters"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            {error && <div className="alert-inline alert-error">{error}</div>}

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={loading || IS_DEMO_DEPLOYMENT}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
              <ArrowRight size={17} />
            </button>
          </form>

          <div className="auth-divider">
            <span>or</span>
          </div>

          <button type="button" className="btn btn-outline btn-full" onClick={handleDemoLogin}>
            <Sparkles size={17} />
            Try Instant Demo Login
          </button>

          <p className="auth-switch-text">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
