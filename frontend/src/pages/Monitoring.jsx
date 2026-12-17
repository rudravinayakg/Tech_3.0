import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Radio,
  Send,
  Trash2,
  ShieldAlert,
  Info,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { useMicrophone } from '../hooks/useMicrophone';

const DEMO_TRANSCRIPTS = [
  {
    label: 'High-Risk Digital Arrest',
    text: 'Pay immediately or you will be arrested. Do not tell anyone.',
  },
  {
    label: 'Medium-Risk Bank Threat',
    text: 'Your bank account is under police investigation.',
  },
  {
    label: 'Low-Risk Normal Call',
    text: 'Hello, how are you?',
  },
];

export default function Monitoring() {
  const navigate = useNavigate();
  const { startMonitoring, stopMonitoring, analyzeText, latestAnalysis } = useShield();

  const [manualText, setManualText] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  const {
    permissionState,
    isRecording,
    audioLevel,
    liveSpeechText,
    speechSupported,
    error: micError,
    startRecording,
    stopRecording,
    clearLiveSpeechText,
  } = useMicrophone();

  const handleStartMonitoring = async () => {
    setError('');
    setStatusMsg('');
    const granted = await startRecording();
    if (granted) {
      await startMonitoring('microphone').catch(() => {});
      setStatusMsg('Microphone is active. Speak or test a phrase below.');
    }
  };

  const handleStopMonitoring = async () => {
    stopRecording();
    await stopMonitoring().catch(() => {});
    setStatusMsg('Monitoring stopped. Microphone is now inactive.');
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    const textToAnalyze = manualText.trim() || liveSpeechText.trim();
    if (!textToAnalyze) {
      setError('Please enter conversation text or record speech before analyzing.');
      return;
    }

    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const source = manualText.trim() ? 'text_input' : 'microphone';
      const res = await analyzeText(textToAnalyze, source);
      setStatusMsg(
        `Analysis complete: ${res.analysis.riskLevel} Risk (${res.analysis.riskScore}/100).`
      );
    } catch (err) {
      setError(err.message || 'Failed to analyze conversation.');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    setManualText('');
    clearLiveSpeechText();
    setStatusMsg('');
    setError('');
  };

  const displayTranscript = manualText || liveSpeechText;

  return (
    <div className="page-stack">
      {/* Privacy & Permission Notice */}
      <div className="notice-banner">
        <Info size={18} style={{ flexShrink: 0 }} />
        <div>
          <strong>Permission &amp; Privacy Guarantee:</strong> Microphone access uses your
          browser&apos;s MediaDevices API only when you click <em>Start Monitoring</em>. This web
          app does <strong>not</strong> intercept other apps or phone/video calls in the background.
        </div>
      </div>

      <div className="grid-2">
        {/* Microphone Control Card */}
        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0 }}>Microphone Monitoring</h3>
            <span className={`pill ${isRecording ? 'pill-active' : 'pill-idle'}`}>
              {isRecording ? (
                <>
                  <Radio size={14} className="pulse-icon" />
                  Microphone Active
                </>
              ) : (
                <>
                  <MicOff size={14} />
                  Microphone Inactive
                </>
              )}
            </span>
          </div>

          <div className="mic-status-grid">
            <div className="mic-meta-item">
              <span className="muted">Permission Status</span>
              <strong style={{ textTransform: 'capitalize' }}>{permissionState}</strong>
            </div>
            <div className="mic-meta-item">
              <span className="muted">Recording Status</span>
              <strong>{isRecording ? 'Recording Audio' : 'Stopped'}</strong>
            </div>
            <div className="mic-meta-item">
              <span className="muted">Live Speech-to-Text</span>
              <strong>{speechSupported ? 'Browser Supported' : 'Manual Fallback'}</strong>
            </div>
          </div>

          {/* Audio Level Meter */}
          <div style={{ margin: '1rem 0' }}>
            <div className="section-label">Microphone Input Level</div>
            <div className="progress-track">
              <div
                className="progress-fill fill-blue"
                style={{ width: `${isRecording ? Math.max(8, audioLevel) : 0}%` }}
              />
            </div>
          </div>

          <div className="row-actions">
            {!isRecording ? (
              <button type="button" className="btn btn-primary" onClick={handleStartMonitoring}>
                <Mic size={17} />
                Start Monitoring
              </button>
            ) : (
              <button type="button" className="btn btn-danger" onClick={handleStopMonitoring}>
                <MicOff size={17} />
                Stop Monitoring
              </button>
            )}
          </div>

          {micError && <div className="alert-inline alert-error" style={{ marginTop: '0.85rem' }}>{micError}</div>}

          {/* Live Transcript Display */}
          <div style={{ marginTop: '1.25rem' }}>
            <div className="section-label">Live Transcript</div>
            <div className="transcript-box">
              {liveSpeechText ? (
                <p style={{ margin: 0 }}>{liveSpeechText}</p>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  {isRecording
                    ? speechSupported
                      ? 'Listening... speak into your microphone.'
                      : 'Microphone is active. Speech-to-text is unavailable in this browser—use manual text input.'
                    : 'Click "Start Monitoring" to capture live speech, or paste a conversation on the right.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Manual Text Input & Demo Transcript */}
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Conversation Text &amp; Demo Transcript</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Paste a call transcript, WhatsApp message, or select a demo case to analyze.
          </p>

          <div className="demo-chips" style={{ marginBottom: '0.85rem' }}>
            {DEMO_TRANSCRIPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setManualText(sample.text)}
              >
                {sample.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleAnalyze}>
            <div className="field-group">
              <label htmlFor="manual-transcript">Conversation Transcript</label>
              <textarea
                id="manual-transcript"
                className="textarea"
                placeholder="Type or paste suspicious call/message text here..."
                value={displayTranscript}
                onChange={(e) => setManualText(e.target.value)}
              />
            </div>

            {error && <div className="alert-inline alert-error">{error}</div>}
            {statusMsg && (
              <div className="alert-inline alert-success">
                <CheckCircle2 size={16} />
                <span>{statusMsg}</span>
              </div>
            )}

            <div className="row-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Send size={16} />
                {busy ? 'Analyzing...' : 'Analyze Conversation'}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleClear}>
                <Trash2 size={16} />
                Clear Transcript
              </button>
            </div>
          </form>

          {latestAnalysis && (
            <div className="mini-result-bar">
              <div>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Latest Result:
                </span>{' '}
                <strong>
                  {latestAnalysis.riskLevel} ({latestAnalysis.riskScore}/100)
                </strong>
              </div>
              <button
                type="button"
                className="btn-link"
                onClick={() => navigate('/risk-detection')}
              >
                Full AI Risk View <ArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {latestAnalysis?.riskLevel === 'HIGH' && (
        <div className="card high-risk-callout">
          <div className="callout-row">
            <ShieldAlert size={24} />
            <div>
              <strong>High-Risk Coercion Detected!</strong> Do not transfer money or share OTPs.
              Consider alerting your trusted contacts or reporting on cybercrime.gov.in.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => navigate('/contacts')}
          >
            Alert Trusted Contacts
          </button>
        </div>
      )}
    </div>
  );
}
