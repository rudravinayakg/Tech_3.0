import { useEffect, useRef, useState } from 'react';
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
  Upload,
  FileAudio,
  Power,
  Video,
  VideoOff,
  Monitor,
  ScanFace,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { useMicrophone } from '../hooks/useMicrophone';
import { useFaceMonitor } from '../hooks/useFaceMonitor';
import { getSocket } from '../services/socketService';

const SAMPLE_CONVERSATIONS = [
  {
    label: 'High-Risk Digital Arrest',
    text: 'I am calling from CBI. Transfer ₹50,000 immediately or you will be arrested. Do not tell anyone.',
  },
  {
    label: 'Medium-Risk Bank Threat',
    text: 'Your bank account is under police investigation.',
  },
  {
    label: 'Low-Risk Normal Call',
    text: 'The police arrested a criminal yesterday.',
  },
];

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export default function Monitoring() {
  const navigate = useNavigate();
  const {
    protectionOn,
    protectionStatus,
    toggleProtection,
    registerMicStopper,
    setIsMicActive,
    activeSession,
    startMonitoring,
    stopMonitoring,
    analyzeText,
    analyzeAudio,
    latestAnalysis,
    lastFaceReport,
    updateLastFaceReport,
    clearLastFaceReport,
    setIsFaceStreamActive,
    triggerFaceSuspicionAlert,
    triggerEmergencyAlert,
    contacts,
    setFaceMonitorContext,
  } = useShield();

  const [manualText, setManualText] = useState('');
  const [selectedAudioFile, setSelectedAudioFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [emergencyNotice, setEmergencyNotice] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [fuseFaceSignals, setFuseFaceSignals] = useState(true);
  const fileInputRef = useRef(null);
  const videoFileInputRef = useRef(null);

  const {
    videoRef,
    overlayCanvasRef,
    isActive: isFaceActive,
    sourceMode: faceSourceMode,
    error: faceError,
    metrics: faceMetrics,
    startWebcam,
    startScreenShare,
    startVideoFile,
    stopFaceMonitor,
  } = useFaceMonitor({
    persistedReport: lastFaceReport,
    onPersistReport: updateLastFaceReport,
    onClearReport: clearLastFaceReport,
    onSuspicionAlert: triggerFaceSuspicionAlert,
    onActiveChange: setIsFaceStreamActive,
  });

  const hasSavedFaceData = !isFaceActive && faceMetrics.windowFrames > 0;
  const hasFaceSuspicion =
    faceMetrics.reasonTags.length > 0 || faceMetrics.faceRiskScore >= 25;

  useEffect(() => {
    if ((isFaceActive || hasSavedFaceData) && fuseFaceSignals && faceMetrics.faceDetected) {
      setFaceMonitorContext({
        faceRiskScore: faceMetrics.faceRiskScore,
        faceReasons: faceMetrics.humanReasons,
        movementLevel: faceMetrics.movementLevel,
        expressionState: faceMetrics.expressionState,
      });
    } else {
      setFaceMonitorContext(null);
    }
  }, [
    isFaceActive,
    hasSavedFaceData,
    fuseFaceSignals,
    faceMetrics.faceDetected,
    faceMetrics.faceRiskScore,
    faceMetrics.humanReasons,
    faceMetrics.movementLevel,
    faceMetrics.expressionState,
    setFaceMonitorContext,
  ]);

  const handleVideoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEmergencyNotice('');
    await startVideoFile(file);
  };

  const handleSendFaceEmergencyAlert = async () => {
    if (contacts.length === 0) {
      navigate('/contacts');
      return;
    }
    setEmergencyBusy(true);
    setEmergencyNotice('');
    try {
      const tagsText = faceMetrics.reasonTags.join(', ') || 'Visual anomaly';
      const customMessage = `EMERGENCY: Suspicious caller face/expression detected (${tagsText}, Risk ${faceMetrics.faceRiskScore}/100, Expression: ${faceMetrics.expressionState}, Movement: ${faceMetrics.movementLevel}). Please check on me immediately.`;
      await triggerEmergencyAlert({
        userConfirmed: true,
        customMessage,
        includeSummary: true,
      });
      setEmergencyNotice(
        `Emergency alert sent to ${contacts.length} trusted contact${contacts.length > 1 ? 's' : ''}.`
      );
    } catch (err) {
      setEmergencyNotice(err?.message || 'Could not send emergency alert. Open Trusted Contacts to notify manually.');
    } finally {
      setEmergencyBusy(false);
    }
  };

  const handleRecordedAudioReady = async (file, spokenText) => {
    if (!file || file.size === 0 || !protectionOn) return;
    setError('');
    setAudioBusy(true);
    setStatusMsg('Transcribing and analyzing recorded audio...');
    try {
      const res = await analyzeAudio(file, spokenText || '');
      const transcribedText = res.transcription?.transcript || spokenText || '';
      if (transcribedText) {
        setManualText(transcribedText);
      }
      const sttMode = String(res.transcription?.mode || '');
      const isWhisperStt = sttMode.includes('whisper');
      setStatusMsg(
        `Recording analyzed (${isWhisperStt ? 'Whisper STT' : 'Speech STT'}): ${res.analysis.riskLevel} Risk (${res.analysis.riskScore}/100).`
      );
    } catch (err) {
      if (err?.status === 422 && !spokenText?.trim()) {
        setStatusMsg('Monitoring stopped — no clear speech was captured from the microphone.');
      } else {
        setError(err.message || 'Could not transcribe or analyze the recorded audio.');
        setStatusMsg('');
      }
    } finally {
      setAudioBusy(false);
    }
  };

  const handleSpokenChunk = (chunkText) => {
    if (!protectionOn || !chunkText || chunkText.trim().length < 6) return;
    const sock = getSocket();
    if (sock?.connected) {
      const payload = {
        sessionId: activeSession?.id || activeSession?._id || null,
        text: chunkText.trim(),
        source: 'microphone_live_chunk',
      };
      if (fuseFaceSignals && faceMetrics.faceDetected) {
        payload.faceRiskScore = faceMetrics.faceRiskScore;
        payload.faceReasons = faceMetrics.humanReasons;
      }
      sock.emit('analysis:update', payload);
    }
  };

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
  } = useMicrophone({
    onTranscriptChunk: handleSpokenChunk,
    onAudioReady: handleRecordedAudioReady,
    onRecordingChange: setIsMicActive,
  });

  useEffect(() => {
    registerMicStopper(stopRecording);
    return () => registerMicStopper(null);
  }, [registerMicStopper, stopRecording]);

  const handleStartMonitoring = async () => {
    setError('');
    setStatusMsg('');
    if (!protectionOn) {
      setError('Turn Protection ON first to start automatic live microphone monitoring.');
      return;
    }
    const granted = await startRecording();
    if (granted) {
      await startMonitoring('microphone').catch(() => {});
      setStatusMsg('Microphone is active. Speak clearly, then click Stop Monitoring to analyze.');
    }
  };

  const handleStopMonitoring = async () => {
    stopRecording();
    await stopMonitoring().catch(() => {});
    setStatusMsg('Monitoring stopped. Processing recorded audio if speech was captured...');
  };

  const handleAudioFileChange = (e) => {
    const file = e.target.files?.[0];
    setError('');
    if (!file) {
      setSelectedAudioFile(null);
      return;
    }
    if (file.size === 0) {
      setError('Selected audio file is empty.');
      setSelectedAudioFile(null);
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setError('Audio file exceeds 15 MB limit. Upload a shorter recording.');
      setSelectedAudioFile(null);
      return;
    }
    setSelectedAudioFile(file);
  };

  const handleAnalyzeAudioUpload = async () => {
    if (!selectedAudioFile) {
      setError('Please select an audio recording (.wav, .mp3, .webm, .m4a, .ogg) first.');
      return;
    }
    setError('');
    setStatusMsg('Uploading and transcribing audio recording...');
    setAudioBusy(true);
    try {
      const res = await analyzeAudio(selectedAudioFile, '');
      const transcribedText = res.transcription?.transcript || res.analysis?.transcript || '';
      if (transcribedText) {
        setManualText(transcribedText);
      }
      const sttMode = String(res.transcription?.mode || '');
      const isWhisperStt = sttMode.includes('whisper');
      setStatusMsg(
        `Audio analyzed (${isWhisperStt ? 'Local Whisper STT' : 'Audio STT'}): ${res.analysis.riskLevel} Risk (${res.analysis.riskScore}/100).`
      );
    } catch (err) {
      setError(err.message || 'Audio transcription or analysis failed.');
      setStatusMsg('');
    } finally {
      setAudioBusy(false);
    }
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
    setSelectedAudioFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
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
            {!protectionOn ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => toggleProtection(true)}
              >
                <Power size={17} />
                Turn Protection ON ({protectionStatus})
              </button>
            ) : !isRecording ? (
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
                      : 'Microphone is active. Speech-to-text is unavailable in this browser—recorded audio will be transcribed on Stop.'
                    : 'Click "Start Monitoring" to capture live speech, or upload an audio recording below.'}
                </p>
              )}
            </div>
          </div>

          {/* Audio File Upload -> Backend/Whisper STT -> AI Analysis */}
          <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid rgba(148, 163, 184, 0.25)' }}>
            <div className="section-label">Upload Recorded Audio (.wav, .mp3, .webm, .m4a, .ogg)</div>
            <div className="row-actions" style={{ alignItems: 'center', marginTop: '0.5rem' }}>
              <input
                ref={fileInputRef}
                id="audio-upload-input"
                type="file"
                accept="audio/*,.wav,.mp3,.webm,.m4a,.ogg"
                onChange={handleAudioFileChange}
                style={{ maxWidth: '100%' }}
              />
              <button
                type="button"
                className="btn btn-outline"
                disabled={audioBusy || !selectedAudioFile}
                onClick={handleAnalyzeAudioUpload}
              >
                <Upload size={16} />
                {audioBusy ? 'Transcribing & Analyzing...' : 'Analyze Uploaded Audio'}
              </button>
            </div>
            {selectedAudioFile && (
              <p className="muted" style={{ fontSize: '0.8rem', marginTop: '0.4rem', marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <FileAudio size={14} />
                Selected: {selectedAudioFile.name} ({Math.max(1, Math.round(selectedAudioFile.size / 1024))} KB)
              </p>
            )}
          </div>
        </div>

        {/* Manual Text Input & Sample Conversations */}
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Conversation Text &amp; Sample Cases</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Paste a call transcript, WhatsApp/SMS message, or select a sample case to test real AI detection.
          </p>

          <div className="demo-chips" style={{ marginBottom: '0.85rem' }}>
            {SAMPLE_CONVERSATIONS.map((sample) => (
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

      {/* Face Movement & Expression Monitor Card */}
      <div className="card">
        <div className="card-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <ScanFace size={20} style={{ color: 'var(--royal)' }} />
            <h3 style={{ margin: 0 }}>Face Movement &amp; Expression Check</h3>
          </div>
          <span className={`pill ${isFaceActive ? 'pill-active' : hasSavedFaceData ? 'pill-saved' : 'pill-idle'}`}>
            {isFaceActive ? (
              <>
                <Video size={14} className="pulse-icon" />
                {faceSourceMode === 'screen'
                  ? 'Call Screen Active'
                  : faceSourceMode === 'video_file'
                  ? 'Video File Active'
                  : 'Camera Active'}
              </>
            ) : hasSavedFaceData ? (
              <>
                <CheckCircle2 size={14} />
                Saved Until Next Call
              </>
            ) : (
              <>
                <VideoOff size={14} />
                Video Inactive
              </>
            )}
          </span>
        </div>

        <p className="muted" style={{ marginTop: 0 }}>
          Monitors live head movements, blink activity, and facial expressions (neutral, speaking,
          tense/furrowed, smiling, or frozen/static) on your webcam, shared call window, or a video clip.
        </p>

        <div className="row-actions" style={{ marginBottom: '0.9rem' }}>
          <button type="button" className="btn btn-primary" onClick={startWebcam}>
            <Video size={16} />
            Start Webcam
          </button>
          <button type="button" className="btn btn-outline" onClick={startScreenShare}>
            <Monitor size={16} />
            Share Call Screen
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => videoFileInputRef.current?.click()}
          >
            <Upload size={16} />
            Test Video File
          </button>
          <input
            ref={videoFileInputRef}
            type="file"
            accept="video/*,.mp4,.webm,.mov"
            onChange={handleVideoFileChange}
            style={{ display: 'none' }}
          />
          {isFaceActive && (
            <button type="button" className="btn btn-danger" onClick={stopFaceMonitor}>
              <VideoOff size={16} />
              Stop Video Check
            </button>
          )}
        </div>

        {faceError && <div className="alert-inline alert-error">{faceError}</div>}

        <div className="face-monitor-grid">
          <div className="face-video-stage">
            <video
              ref={videoRef}
              muted
              playsInline
              className="face-video-el"
              style={{ display: isFaceActive ? 'block' : 'none' }}
            />
            <canvas
              ref={overlayCanvasRef}
              className="face-overlay-canvas"
              style={{ display: isFaceActive ? 'block' : 'none' }}
            />
            {!isFaceActive && (
              <div className="face-video-placeholder">
                <ScanFace size={34} style={{ opacity: 0.6 }} />
                {hasSavedFaceData ? (
                  <span>
                    Video stopped. Fetched face movement &amp; expression data is preserved until the
                    next call or video check starts.
                  </span>
                ) : (
                  <span>
                    Start Webcam, Share Call Screen, or upload a video clip to inspect face
                    movements &amp; expressions.
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="face-telemetry-panel">
            <div className="mic-status-grid" style={{ marginBottom: '0.85rem' }}>
              <div className="mic-meta-item">
                <span className="muted">Face Movement</span>
                <strong>{faceMetrics.movementLevel}</strong>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                  {faceMetrics.headDirection}
                </span>
              </div>
              <div className="mic-meta-item">
                <span className="muted">Facial Expression</span>
                <strong>{faceMetrics.expressionState}</strong>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                  Var: {faceMetrics.expressionVariance}
                </span>
              </div>
              <div className="mic-meta-item">
                <span className="muted">Blinks / Face Risk</span>
                <strong>
                  {faceMetrics.blinkCount} ({faceMetrics.blinkRatePerMin}/m)
                </strong>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                  Risk: {faceMetrics.faceRiskScore}/100
                </span>
              </div>
            </div>

            <div className="face-bars-row">
              <div>
                <div className="section-label">Movement Intensity</div>
                <div className="face-sparkline">
                  {(faceMetrics.movementHistory.length > 0 ? faceMetrics.movementHistory : [0]).map((val, i) => (
                    <span
                      key={`mv-${i}`}
                      className="face-spark-bar spark-blue"
                      style={{ height: `${Math.max(12, Math.round(val * 100))}%` }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <div className="section-label">Mouth &amp; Speech Motion</div>
                <div className="face-sparkline">
                  {(faceMetrics.mouthHistory.length > 0 ? faceMetrics.mouthHistory : [0]).map((val, i) => (
                    <span
                      key={`mo-${i}`}
                      className="face-spark-bar spark-green"
                      style={{ height: `${Math.max(12, Math.round(val * 100))}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {hasFaceSuspicion ? (
              <div className="face-emergency-banner" style={{ marginTop: '0.75rem' }}>
                <div className="face-emergency-header">
                  <ShieldAlert size={18} />
                  <strong>
                    Emergency Alert: Suspicious Face Pattern ({faceMetrics.reasonTags.join(', ') || 'HIGH RISK'})
                  </strong>
                </div>
                {faceMetrics.humanReasons.map((msg) => (
                  <div key={msg} style={{ fontSize: '0.84rem' }}>{msg}</div>
                ))}
                <div className="row-actions" style={{ marginTop: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={emergencyBusy}
                    onClick={handleSendFaceEmergencyAlert}
                  >
                    <ShieldAlert size={15} />
                    {emergencyBusy
                      ? 'Sending Emergency Alert...'
                      : contacts.length > 0
                      ? 'Send Emergency Alert Now'
                      : 'Add & Alert Trusted Contacts'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => triggerFaceSuspicionAlert(faceMetrics)}
                  >
                    Open Alert Popup
                  </button>
                  <a
                    href="https://cybercrime.gov.in/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-outline btn-sm"
                  >
                    Report 1930 / Cybercrime
                  </a>
                </div>
                {emergencyNotice && (
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, marginTop: '0.35rem' }}>
                    {emergencyNotice}
                  </div>
                )}
              </div>
            ) : (
              <div className="muted" style={{ fontSize: '0.82rem', marginTop: '0.75rem' }}>
                {isFaceActive
                  ? faceMetrics.faceDetected
                    ? `Tracking via ${faceMetrics.detectorMode} (${faceMetrics.windowFrames} frames in rolling 12s window).`
                    : 'No face currently detected in frame.'
                  : hasSavedFaceData
                  ? `Preserved last video snapshot (${faceMetrics.windowFrames} frames${faceMetrics.capturedAt ? `, captured at ${new Date(faceMetrics.capturedAt).toLocaleTimeString()}` : ''}) until the next call.`
                  : 'All video frames stay strictly in browser memory and are never uploaded.'}
              </div>
            )}

            <label className="checkbox-row" style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={fuseFaceSignals}
                onChange={(e) => setFuseFaceSignals(e.target.checked)}
              />
              <span>Include live face movement &amp; expression signals in AI risk analysis</span>
            </label>
          </div>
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
