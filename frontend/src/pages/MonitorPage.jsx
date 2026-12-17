import { useState } from 'react';
import { useShield } from '../context/ShieldContext';
import { useMicrophone } from '../hooks/useMicrophone';
import RiskGauge from '../components/RiskGauge';

const SAMPLES = {
  normal: 'The police arrested a criminal yesterday after the bank robbery investigation.',
  digitalArrest:
    'I am a CBI officer calling from headquarters. Your Aadhaar is linked to a money laundering parcel. Stay on this video call, do not disconnect and do not tell your family. Transfer Rs 50,000 immediately or you will be arrested.',
  bankOtp:
    'Your bank KYC verification is suspended today. Share your OTP and UPI PIN right now or your account will be frozen.'
};

export default function MonitorPage() {
  const {
    analyzeTextSubmission,
    analyzeAudioSubmission,
    ensureActiveSession,
    latestAnalysis,
    transcriptFeed
  } = useShield();

  const [textInput, setTextInput] = useState('');
  const [sourceType, setSourceType] = useState('whatsapp_paste');
  const [selectedFile, setSelectedFile] = useState(null);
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
    stopRecording
  } = useMicrophone({
    onTranscriptChunk: async (chunk) => {
      if (chunk.length > 12) {
        try {
          await analyzeTextSubmission(chunk, 'microphone');
        } catch {
          // ignore transient chunk errors
        }
      }
    },
    onAudioReady: async (file, transcript) => {
      setStatusMsg('Uploading recorded session audio for analysis...');
      try {
        const res = await analyzeAudioSubmission(file, transcript);
        setStatusMsg(
          `Recording analyzed (${res.transcription?.mode || 'audio'}): Risk ${res.analysis.riskScore}/100 (${res.analysis.riskLevel})`
        );
      } catch (err) {
        setError(err.message);
      }
    }
  });

  const handleStartMic = async () => {
    setError('');
    setStatusMsg('');
    try {
      await ensureActiveSession('microphone');
    } catch {
      // allow microphone capture even if session creation warns
    }
    await startRecording();
  };

  const handleAnalyzeText = async (e) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const res = await analyzeTextSubmission(textInput, sourceType);
      setStatusMsg(
        `Analysis complete: Risk Score ${res.analysis.riskScore}/100 (${res.analysis.riskLevel})`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzeAudio = async (e) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError('');
    setStatusMsg('');
    setBusy(true);
    try {
      const res = await analyzeAudioSubmission(selectedFile, '');
      setStatusMsg(
        `Audio analyzed (${res.transcription?.mode || 'transcribed'}): Risk ${res.analysis.riskScore}/100 (${res.analysis.riskLevel})`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="grid-2">
        {/* Text / WhatsApp / SMS Paste Analyzer */}
        <div className="card">
          <h3>Analyze Suspicious Message / Chat</h3>
          <p className="muted">
            Paste WhatsApp messages, SMS alerts, or call notes for context-aware scam detection.
          </p>

          <div className="row-actions" style={{ marginBottom: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setTextInput(SAMPLES.normal)}
            >
              Sample: Benign News
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => setTextInput(SAMPLES.digitalArrest)}
            >
              Sample: Digital Arrest Scam
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setTextInput(SAMPLES.bankOtp)}
            >
              Sample: Bank / OTP Scam
            </button>
          </div>

          <form onSubmit={handleAnalyzeText}>
            <div className="field-group">
              <label>Message Source</label>
              <select
                className="select"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value)}
              >
                <option value="whatsapp_paste">WhatsApp Message / Chat</option>
                <option value="sms_paste">SMS Message</option>
                <option value="text_input">Phone / Video Call Notes</option>
              </select>
            </div>

            <div className="field-group">
              <label>Conversation Text</label>
              <textarea
                className="textarea"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Paste suspicious caller or message text here..."
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={busy || !textInput.trim()}>
              {busy ? 'Analyzing...' : 'Analyze Text'}
            </button>
          </form>
        </div>

        {/* Microphone Permission + Live Monitoring + Audio Upload */}
        <div className="card">
          <h3>Microphone & Audio Monitoring</h3>
          <p className="muted">
            Starts only when you grant microphone permission and press Start. Browser speech recognition:{' '}
            <strong>{speechSupported ? 'Supported' : 'Use audio upload / text fallback'}</strong>.
          </p>

          <div
            style={{
              padding: '0.75rem',
              borderRadius: '10px',
              background: '#071226',
              border: '1px solid #1f3b73',
              marginBottom: '0.9rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <span>Mic Permission: <strong>{permissionState}</strong></span>
              <span>Level: {audioLevel}%</span>
            </div>
            <div className="chart-bar-track">
              <div
                className="chart-bar-fill"
                style={{ width: `${audioLevel}%`, background: isRecording ? '#22c55e' : '#38bdf8' }}
              />
            </div>
          </div>

          <div className="row-actions" style={{ marginBottom: '1rem' }}>
            {!isRecording ? (
              <button type="button" className="btn btn-success" onClick={handleStartMic}>
                Grant Mic & Start Monitoring
              </button>
            ) : (
              <button type="button" className="btn btn-danger" onClick={stopRecording}>
                Stop & Analyze Recording
              </button>
            )}
          </div>

          {micError && <p style={{ color: '#f87171', fontSize: '0.86rem' }}>{micError}</p>}

          <hr style={{ borderColor: '#1f3b73', margin: '1rem 0' }} />

          <form onSubmit={handleAnalyzeAudio}>
            <div className="field-group">
              <label>Or Upload Call Recording (.wav, .mp3, .webm, .m4a)</label>
              <input
                type="file"
                accept="audio/*"
                className="input"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </div>
            <button type="submit" className="btn btn-secondary" disabled={busy || !selectedFile}>
              Upload & Transcribe Audio
            </button>
          </form>
        </div>
      </div>

      {(statusMsg || error) && (
        <div className={`card ${error ? 'card-danger' : ''}`}>
          {statusMsg && <div style={{ color: '#93c5fd', fontWeight: 600 }}>{statusMsg}</div>}
          {error && <div style={{ color: '#fca5a5', fontWeight: 600 }}>{error}</div>}
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h3>Live Transcript Stream</h3>
          <div className="transcript-box">
            {liveSpeechText && (
              <div style={{ marginBottom: '0.7rem', color: '#38bdf8' }}>
                <strong>[Live Mic]:</strong> {liveSpeechText}
              </div>
            )}
            {transcriptFeed.length === 0 && !liveSpeechText ? (
              <span className="muted">No transcript chunks captured in this session yet.</span>
            ) : (
              transcriptFeed.map((item, idx) => (
                <div key={`${item.timestamp}-${idx}`} style={{ marginBottom: '0.55rem' }}>
                  <span className="muted" style={{ fontSize: '0.75rem' }}>
                    [{item.source}]
                  </span>{' '}
                  {item.text}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          <h3>Current Detection Result</h3>
          <RiskGauge
            score={latestAnalysis?.riskScore ?? 0}
            level={latestAnalysis?.riskLevel ?? 'Low'}
          />
          {latestAnalysis?.recommendedActions?.length > 0 && (
            <ul style={{ marginTop: '0.85rem', paddingLeft: '1.1rem' }}>
              {latestAnalysis.recommendedActions.map((act) => (
                <li key={act}>{act}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
