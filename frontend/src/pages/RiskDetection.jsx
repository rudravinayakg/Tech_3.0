import { useState } from 'react';
import { BrainCircuit, Sparkles, Send } from 'lucide-react';
import RiskCard from '../components/RiskCard';
import { useShield } from '../context/ShieldContext';
import { DEMO_SAMPLE_CASES } from '../services/riskService';

export default function RiskDetection() {
  const { latestAnalysis, analyzeText } = useShield();
  const [customText, setCustomText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const runAnalysis = async (text) => {
    if (!text.trim()) {
      setError('Please enter a conversation transcript to analyze.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await analyzeText(text, 'risk_tester');
    } catch (err) {
      setError(err.message || 'Analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runAnalysis(customText);
  };

  return (
    <div className="page-stack">
      <div className="card">
        <div className="card-header-row">
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BrainCircuit size={20} style={{ color: '#2563eb' }} />
              AI Coercion &amp; Scam Risk Analyzer
            </h3>
            <p className="muted" style={{ margin: '0.3rem 0 0' }}>
              Test the demonstration cases below or enter any conversation text. Results use{' '}
              <code>riskService.js</code>, ready for Member 3&apos;s AI/ML model output.
            </p>
          </div>
          <span className="pill pill-info">
            <Sparkles size={14} />
            Demo AI Cases Ready
          </span>
        </div>

        <div className="demo-cases-grid" style={{ marginTop: '1rem' }}>
          {DEMO_SAMPLE_CASES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="demo-case-btn"
              disabled={busy}
              onClick={() => {
                setCustomText(sample.transcript);
                runAnalysis(sample.transcript);
              }}
            >
              <div className="demo-case-title">{sample.label}</div>
              <div className="demo-case-text">&ldquo;{sample.transcript}&rdquo;</div>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ marginTop: '1rem' }}>
          <div className="field-group">
            <label htmlFor="risk-custom-input">Custom Conversation Input</label>
            <div className="inline-form-row">
              <input
                id="risk-custom-input"
                type="text"
                className="input"
                placeholder="Enter a suspicious phrase or transcript..."
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
              />
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Send size={16} />
                {busy ? 'Analyzing...' : 'Analyze'}
              </button>
            </div>
          </div>
          {error && <div className="alert-inline alert-error">{error}</div>}
        </form>
      </div>

      <RiskCard analysis={latestAnalysis} />
    </div>
  );
}
