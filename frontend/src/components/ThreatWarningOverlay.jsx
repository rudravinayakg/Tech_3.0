import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Home,
  MicOff,
  PhoneCall,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { downloadIncidentPdfFile, formatIncidentReportText } from '../services/reportService';

const MEDIUM_SAFETY_STEPS = [
  'Do not share OTPs, ATM/UPI PINs, or passwords with anyone.',
  'Do not transfer money because someone is pressuring or rushing you.',
  'Do not trust a caller solely because they claim to be a police officer, CBI/ED, or government official.',
  'Contact the relevant bank or department using an independently verified official number.',
  'Speak to a trusted family member or friend before taking any financial action.',
];

const HIGH_SAFETY_STEPS = [
  'STOP any requested money transfer or UPI payment immediately.',
  'DO NOT share OTPs, PINs, passwords, Aadhaar/PAN copies, or banking details.',
  'DO NOT install screen-sharing apps (AnyDesk, TeamViewer) or grant remote access.',
  'DO NOT obey instructions to stay on a video call in secret or isolate yourself from family.',
  'Independently verify the caller directly through your local police station or official bank branch.',
  'Contact a trusted person right now using a separate phone or communication channel.',
  'If money has already been transferred in India, call National Cybercrime Helpline 1930 or report at cybercrime.gov.in.',
];

export default function ThreatWarningOverlay() {
  const {
    activeWarning,
    acknowledgeWarning,
    stopMonitoringFromWarning,
    activeSession,
    isMicActive,
    isDemoMode,
    user,
  } = useShield();
  const navigate = useNavigate();

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [stopBusy, setStopBusy] = useState(false);
  const [monitoringStoppedNotice, setMonitoringStoppedNotice] = useState(false);
  const [actionError, setActionError] = useState('');
  const primaryHeadingRef = useRef(null);

  useEffect(() => {
    if (activeWarning) {
      setActionError('');
      setMonitoringStoppedNotice(false);
      // Focus heading for keyboard & screen-reader accessibility when alert opens
      primaryHeadingRef.current?.focus();
    }
  }, [activeWarning?.id, activeWarning?.riskLevel]);

  if (!activeWarning) return null;

  const isHigh = String(activeWarning.riskLevel || '').toUpperCase() === 'HIGH';
  const score = Math.max(0, Math.min(100, Number(activeWarning.riskScore ?? 0)));
  const confidencePct =
    typeof activeWarning.confidenceScore === 'number' &&
    Number.isFinite(activeWarning.confidenceScore)
      ? `${Math.round(activeWarning.confidenceScore * 100)}%`
      : 'Not available (rule/heuristic signal)';

  const incidentId = activeWarning.incidentId || null;
  const categories = Array.isArray(activeWarning.detectedCategories)
    ? activeWarning.detectedCategories
    : [];
  const evidence = Array.isArray(activeWarning.evidence) ? activeWarning.evidence : [];
  const baseSteps = isHigh ? HIGH_SAFETY_STEPS : MEDIUM_SAFETY_STEPS;
  const customActions = Array.isArray(activeWarning.recommendedActions)
    ? activeWarning.recommendedActions.filter(
        (act) => !baseSteps.some((step) => step.toLowerCase() === String(act).toLowerCase())
      )
    : [];

  const canStopMonitoring = Boolean(activeSession || isMicActive);

  const handleViewIncident = async () => {
    if (!incidentId) {
      setActionError('No persisted incident ID is attached to this transient alert.');
      return;
    }
    await acknowledgeWarning();
    navigate(`/reports?incidentId=${encodeURIComponent(incidentId)}`);
  };

  const handleDownloadPdf = async () => {
    if (!incidentId) {
      setActionError('PDF export is unavailable because no incident record ID was generated yet.');
      return;
    }
    setActionError('');
    setPdfBusy(true);
    try {
      if (isDemoMode || String(incidentId).startsWith('demo-')) {
        const text = formatIncidentReportText(activeWarning, user);
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coercion-shield-report-${incidentId}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        const pdfBlob = await downloadIncidentPdfFile(incidentId);
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coercion-shield-report-${incidentId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setActionError(err.message || 'Could not download incident PDF report.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleAcknowledge = async () => {
    await acknowledgeWarning();
  };

  const handleReturnToDashboard = async () => {
    await acknowledgeWarning();
    navigate('/');
  };

  const handleAlertContacts = async () => {
    await acknowledgeWarning();
    navigate('/contacts');
  };

  const handleStopMonitoring = async () => {
    setStopBusy(true);
    setActionError('');
    try {
      await stopMonitoringFromWarning();
      setMonitoringStoppedNotice(true);
    } catch (err) {
      setActionError(err.message || 'Failed to stop monitoring cleanly.');
    } finally {
      setStopBusy(false);
    }
  };

  return (
    <div
      className={`threat-fullscreen-backdrop ${isHigh ? 'threat-backdrop-high' : 'threat-backdrop-medium'}`}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="threat-warning-heading"
      aria-describedby="threat-warning-desc"
      data-testid="threat-warning-overlay"
      data-risk-level={isHigh ? 'HIGH' : 'MEDIUM'}
    >
      <div className={`threat-fullscreen-container ${isHigh ? 'threat-panel-high' : 'threat-panel-medium'}`}>
        {/* Top Emergency Header Bar */}
        <div className="threat-topbar">
          <div className="threat-severity-row">
            <span className={`threat-level-pill ${isHigh ? 'level-pill-high' : 'level-pill-medium'}`}>
              {isHigh ? <ShieldAlert size={18} /> : <AlertTriangle size={18} />}
              <span>{isHigh ? 'HIGH RISK • CRITICAL EMERGENCY' : 'MEDIUM RISK • CAUTION WARNING'}</span>
            </span>
            {activeWarning.escalated && (
              <span className="threat-escalated-pill">ESCALATED FROM MEDIUM TO HIGH</span>
            )}
          </div>
          <div className="threat-meta-timestamp">
            <span>
              Source: <strong>{String(activeWarning.source || 'analysis').replaceAll('_', ' ')}</strong>
            </span>
            <span>•</span>
            <span>
              {activeWarning.timestamp
                ? new Date(activeWarning.timestamp).toLocaleTimeString()
                : 'Just now'}
            </span>
          </div>
        </div>

        {/* Hero Alert Icon + Heading */}
        <div className="threat-hero">
          <div className={`threat-hero-icon ${isHigh ? 'hero-icon-high' : 'hero-icon-medium'}`} aria-hidden="true">
            {isHigh ? <ShieldAlert size={48} strokeWidth={2.2} /> : <AlertTriangle size={46} strokeWidth={2.2} />}
          </div>
          <h1
            id="threat-warning-heading"
            ref={primaryHeadingRef}
            tabIndex={-1}
            className="threat-main-heading"
          >
            {isHigh
              ? activeWarning.isVisualAlert && activeWarning.title
                ? activeWarning.title
                : 'DANGER — POSSIBLE DIGITAL ARREST / FINANCIAL SCAM'
              : activeWarning.isVisualAlert && activeWarning.title
              ? activeWarning.title
              : 'WARNING — SUSPICIOUS CONVERSATION DETECTED'}
          </h1>
          <p id="threat-warning-desc" className="threat-lead">
            {activeWarning.isVisualAlert
              ? `Suspicious video face movement or expression cues were observed (${activeWarning.movementLevel || 'anomalous'} movement, ${activeWarning.expressionState || 'flagged'} expression). Verify caller identity independently.`
              : isHigh
              ? 'Strong patterns of impersonation, coercion, or financial pressure were detected. Stay calm, stop any transfer, and verify independently.'
              : 'This conversation shows suspicious indicators that may signal a scam or pressure tactic. Do not share sensitive details before verifying.'}
          </p>
          <p className="threat-disclaimer">
            AI-generated risk assessment — not conclusive legal proof of fraud. Always verify through official channels.
          </p>
        </div>

        {/* Key Risk Metrics Strip */}
        <div className="threat-metrics-grid">
          <div className="threat-metric-box">
            <span className="threat-metric-label">Overall Risk Score</span>
            <strong className="threat-metric-value" data-testid="warning-risk-score">
              {score} / 100
            </strong>
            <span className="threat-metric-sub">{isHigh ? 'High Tier (70–100)' : 'Medium Tier (30–69)'}</span>
          </div>
          <div className="threat-metric-box">
            <span className="threat-metric-label">AI Detection Confidence</span>
            <strong className="threat-metric-value">{confidencePct}</strong>
            <span className="threat-metric-sub">Separate from heuristic risk score</span>
          </div>
          <div className="threat-metric-box">
            <span className="threat-metric-label">Detected Threat Categories</span>
            <strong className="threat-metric-value">
              {categories.length || activeWarning.detectedLabels?.length || 1}
            </strong>
            <span className="threat-metric-sub">
              {incidentId ? `Incident ID: ${String(incidentId).slice(-8)}` : 'Live / Transient Alert'}
            </span>
          </div>
        </div>

        {/* Explanation + Evidence Excerpts */}
        <div className="threat-content-grid">
          <section className="threat-section-card" aria-label="Detected Threats and Evidence">
            <h2 className="threat-section-title">Why This Was Flagged</h2>
            <p className="threat-explanation-text">
              {activeWarning.explanation ||
                activeWarning.summary ||
                (activeWarning.isVisualAlert
                  ? 'Unusual live video face movement or expression indicators detected.'
                  : 'Coercive or impersonation phrases detected in the conversation.')}
            </p>

            {Array.isArray(activeWarning.reasons) && activeWarning.reasons.length > 0 && (
              <ul className="threat-safety-steps" style={{ marginTop: '0.65rem' }}>
                {activeWarning.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}

            {(activeWarning.detectedLabels?.length > 0 || categories.length > 0) && (
              <div style={{ marginTop: '0.8rem' }}>
                <div className="threat-sub-label">Detected Threat Categories</div>
                <div className="threat-chips-wrap">
                  {(categories.length > 0
                    ? categories.map((c) => c.label || c.category)
                    : activeWarning.detectedLabels
                  ).map((lbl) => (
                    <span key={lbl} className={`threat-chip ${isHigh ? 'chip-danger-dark' : 'chip-warn-dark'}`}>
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div style={{ marginTop: '0.85rem' }}>
              <div className="threat-sub-label">Suspicious Transcript Excerpts &amp; Evidence</div>
              {evidence.length > 0 ? (
                <div className="threat-chips-wrap">
                  {evidence.map((item) => (
                    <span key={item} className="threat-evidence-pill">
                      &ldquo;{item}&rdquo;
                    </span>
                  ))}
                </div>
              ) : null}
              {activeWarning.transcript && (
                <blockquote className="threat-transcript-excerpt">
                  &ldquo;{activeWarning.transcript}&rdquo;
                </blockquote>
              )}
            </div>

            {/* A. View Threat Details Toggle */}
            <button
              type="button"
              id="warning-toggle-details-btn"
              className="btn threat-btn-ghost"
              style={{ marginTop: '0.85rem' }}
              onClick={() => setDetailsOpen((prev) => !prev)}
              aria-expanded={detailsOpen}
            >
              {detailsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              {detailsOpen ? 'Hide Full Threat Details' : 'View Threat Details'}
            </button>

            {detailsOpen && (
              <div className="threat-details-drawer" data-testid="warning-details-panel">
                <div className="threat-sub-label">Detailed Category Breakdown</div>
                {categories.length > 0 ? (
                  <ul className="threat-details-list">
                    {categories.map((cat) => (
                      <li key={cat.category || cat.label}>
                        <strong>{cat.label || cat.category}</strong>
                        {typeof cat.confidence === 'number' && (
                          <span> — Confidence: {Math.round(cat.confidence * 100)}%</span>
                        )}
                        {cat.explanation && <div className="threat-detail-note">{cat.explanation}</div>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="threat-detail-note" style={{ margin: '0.25rem 0 0.6rem' }}>
                    {activeWarning.summary || activeWarning.explanation}
                  </p>
                )}
                <div className="threat-sub-label" style={{ marginTop: '0.65rem' }}>
                  Full Relevant Transcript
                </div>
                <pre className="threat-full-transcript">
                  {activeWarning.transcript || 'No transcript text available.'}
                </pre>
              </div>
            )}
          </section>

          {/* B. Recommended Safety Actions */}
          <section className="threat-section-card" aria-label="Recommended Safety Instructions">
            <h2 className="threat-section-title">
              {isHigh ? 'Immediate Safety Instructions' : 'Recommended Safety Actions'}
            </h2>
            <ol className="threat-safety-steps">
              {baseSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
              {customActions.map((act) => (
                <li key={act}>{act}</li>
              ))}
            </ol>

            {isHigh && (
              <div className="threat-helpline-row">
                <a href="tel:1930" className="btn threat-btn-emergency">
                  <PhoneCall size={16} />
                  Call Cybercrime Helpline 1930
                </a>
                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noreferrer"
                  className="btn threat-btn-ghost"
                >
                  Report at cybercrime.gov.in
                  <ExternalLink size={15} />
                </a>
              </div>
            )}
          </section>
        </div>

        {/* Inline Feedback Notices */}
        {monitoringStoppedNotice && (
          <div className="threat-status-banner banner-ok" role="status">
            <CheckCircle2 size={17} />
            <span>Live microphone monitoring stopped and audio resources released. Your incident remains saved.</span>
          </div>
        )}
        {actionError && (
          <div className="threat-status-banner banner-err" role="alert">
            <AlertTriangle size={17} />
            <span>{actionError}</span>
          </div>
        )}

        {/* C–G. Primary Action Bar */}
        <div className="threat-actions-footer">
          <div className="threat-action-group">
            <button
              type="button"
              id="warning-view-incident-btn"
              className="btn threat-btn-light"
              disabled={!incidentId}
              onClick={handleViewIncident}
              title={incidentId ? 'Open full incident details in Reports' : 'No incident ID attached'}
            >
              <FileText size={16} />
              View Incident Report
            </button>
            <button
              type="button"
              id="warning-download-pdf-btn"
              className="btn threat-btn-light"
              disabled={!incidentId || pdfBusy}
              onClick={handleDownloadPdf}
            >
              <Download size={16} />
              {pdfBusy ? 'Generating PDF...' : 'Download Report (PDF)'}
            </button>
            <button
              type="button"
              id="warning-contacts-btn"
              className="btn threat-btn-ghost"
              onClick={handleAlertContacts}
            >
              <Users size={16} />
              Alert Trusted Contacts
            </button>
          </div>

          <div className="threat-action-group">
            <button
              type="button"
              id="warning-stop-monitoring-btn"
              className="btn threat-btn-emergency"
              disabled={stopBusy || !canStopMonitoring}
              onClick={handleStopMonitoring}
            >
              <MicOff size={16} />
              {stopBusy
                ? 'Stopping...'
                : canStopMonitoring
                ? 'Stop Monitoring'
                : monitoringStoppedNotice
                ? 'Monitoring Stopped'
                : 'Mic Not Active'}
            </button>
            <button
              type="button"
              id="warning-acknowledge-btn"
              className="btn threat-btn-warn"
              onClick={handleAcknowledge}
            >
              <CheckCircle2 size={16} />
              Acknowledge Warning
            </button>
            <button
              type="button"
              id="warning-return-dashboard-btn"
              className="btn threat-btn-ghost"
              onClick={handleReturnToDashboard}
            >
              <Home size={16} />
              Return to Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
