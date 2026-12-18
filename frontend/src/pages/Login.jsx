import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff, Lock, Mail, ArrowRight, Sparkles, CheckCircle2 } from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { createDemoSession, IS_DEMO_DEPLOYMENT, loginUser } from '../services/authService';

export default function Login() {
  const { saveAuth } = useShield();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const validate = () => {
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!password || password.length < 6) {
      return 'Password must be at least 6 characters.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (IS_DEMO_DEPLOYMENT) {
      setError('Live sign-in is unavailable in this preview. Use Demo Login to continue.');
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
      const authData = await loginUser({ email: email.trim(), password });
      saveAuth(authData);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = () => {
    const demoAuth = createDemoSession();
    saveAuth(demoAuth);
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

          <h1 className="auth-headline">
            Protect yourself from fake police threats &amp; digital arrest scams.
          </h1>
          <p className="auth-desc">
            Analyze suspicious calls or messages, detect coercion patterns in real time, alert
            trusted family members, and generate cybercrime reports in seconds.
          </p>

          <ul className="auth-highlights">
            <li>
              <CheckCircle2 size={18} />
              <span>Permission-based microphone monitoring with visible indicator</span>
            </li>
            <li>
              <CheckCircle2 size={18} />
              <span>AI risk scoring (0–100) with clear safety recommendations</span>
            </li>
            <li>
              <CheckCircle2 size={18} />
              <span>Trusted family alerts with mandatory user confirmation</span>
            </li>
            <li>
              <CheckCircle2 size={18} />
              <span>One-click incident reports for cybercrime.gov.in &amp; 1930</span>
            </li>
          </ul>
        </div>

        <div className="card auth-card">
          <div className="auth-tabs">
            <span className="auth-tab auth-tab-active">Sign In</span>
            <Link to="/register" className="auth-tab">
              Create Account
            </Link>
          </div>

          <h2 style={{ margin: '0 0 0.35rem' }}>Welcome Back</h2>
          <p className="muted" style={{ marginTop: 0, marginBottom: '1.25rem' }}>
            Sign in to access your protection dashboard.
          </p>

          {IS_DEMO_DEPLOYMENT && (
            <div className="alert-inline alert-info">
              Live sign-in is unavailable here. Details entered below are not sent or saved; use
              Demo Login to explore the preview.
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <div className="field-group">
              <label htmlFor="login-email">Email Address</label>
              <div className="input-with-icon">
                <Mail size={17} className="input-icon" />
                <input
                  id="login-email"
                  type="email"
                  className="input input-padded"
                  placeholder="citizen@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="login-password">Password</label>
              <div className="input-with-icon">
                <Lock size={17} className="input-icon" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input input-padded input-padded-right"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {loading ? 'Signing In...' : 'Sign In'}
              <ArrowRight size={17} />
            </button>
          </form>

          <div className="auth-divider">
            <span>or</span>
          </div>

          <button type="button" className="btn btn-outline btn-full" onClick={handleDemoLogin}>
            <Sparkles size={17} />
            Continue with Demo Login
          </button>

          <p className="auth-switch-text">
            New to Coercion Shield? <Link to="/register">Create an account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
