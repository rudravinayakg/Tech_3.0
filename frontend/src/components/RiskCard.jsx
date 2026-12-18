import { AlertTriangle, CheckCircle2, ShieldAlert, Info } from 'lucide-react';

export default function RiskCard({ analysis }) {
  if (!analysis) {
    return (
      <div className="card">
        <p className="muted">No conversation analyzed yet. Run a check to view the risk breakdown.</p>
      </div>
    );
  }

  const score = Math.max(0, Math.min(100, Number(analysis.riskScore ?? 0)));
  const level = String(analysis.riskLevel || 'LOW').toUpperCase();

  const toneClass =
    level === 'HIGH' ? 'risk-high' : level === 'MEDIUM' ? 'risk-medium' : 'risk-low';
  const badgeClass =
    level === 'HIGH' ? 'badge-high' : level === 'MEDIUM' ? 'badge-medium' : 'badge-low';
  const levelLabel =
    level === 'HIGH' ? 'High Risk' : level === 'MEDIUM' ? 'Medium Risk' : 'Low Risk';

  const Icon =
    level === 'HIGH' ? ShieldAlert : level === 'MEDIUM' ? AlertTriangle : CheckCircle2;

  return (
    <div className={`card risk-card ${toneClass}`}>
      <div className="risk-header">
        <div className="risk-title-group">
          <Icon size={24} className={`risk-icon-${level.toLowerCase()}`} />
          <div>
            <h3 style={{ margin: 0 }}>AI Risk Assessment</h3>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              {analysis.isDemo
                ? 'Demonstration Risk Service Output (AI/ML endpoint ready)'
                : 'Live AI/ML Risk Engine Output'}
            </span>
          </div>
        </div>
        <span className={`badge ${badgeClass}`}>{levelLabel}</span>
      </div>

      {/* Contextual Assessment & Audio Source */}
      {(analysis.overallAssessment || analysis.conversationContext || analysis.audioTranscription) && (
        <div className="phrase-chips" style={{ marginBottom: '0.85rem' }}>
          {analysis.overallAssessment && (
            <span className="pill pill-info" style={{ textTransform: 'capitalize' }}>
              Assessment: {analysis.overallAssessment}
            </span>
          )}
          {analysis.conversationContext?.is_reported_incident && (
            <span className="pill pill-safe">Reported Incident (Third-Person)</span>
          )}
          {analysis.conversationContext?.is_negated && !analysis.detectedCategories?.length && (
            <span className="pill pill-safe">Negated / Protective Advice</span>
          )}
          {analysis.conversationContext?.is_directed_at_recipient && (
            <span className="pill pill-active">Direct Threat to Recipient</span>
          )}
          {analysis.audioTranscription?.mode && (
            <span className="pill pill-idle">
              Audio STT:{' '}
              {String(analysis.audioTranscription.mode).includes('whisper')
                ? 'Local Whisper'
                : 'Browser Speech'}
            </span>
          )}
        </div>
      )}

      {/* Score + Progress Bar */}
      <div className="risk-score-section">
        <div className="risk-score-row">
          <span className="risk-score-number">{score}</span>
          <span className="risk-score-max">/ 100 Risk Score</span>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className={`progress-fill fill-${level.toLowerCase()}`} style={{ width: `${score}%` }} />
        </div>
        <div className="progress-scale">
          <span>0 (Safe)</span>
          <span>30 (Medium)</span>
          <span>70 (High)</span>
          <span>100</span>
        </div>
        {analysis.scoreNote && (
          <p className="muted" style={{ fontSize: '0.78rem', marginTop: '0.45rem', marginBottom: 0 }}>
            {analysis.scoreNote}
          </p>
        )}
      </div>

      {/* Transcript */}
      <div className="risk-section">
        <div className="section-label">Analyzed Transcript</div>
        <div className="transcript-quote">
          &ldquo;{analysis.transcript || 'No transcript provided'}&rdquo;
        </div>
      </div>

      {/* Detected Threat Categories & Confidence (separate from Risk Score) */}
      {analysis.detectedCategories?.length > 0 && (
        <div className="risk-section">
          <div className="section-label">Detected Threat Categories &amp; Detection Confidence</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {analysis.detectedCategories.map((cat) => (
              <div
                key={cat.category}
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong>{cat.label}</strong>
                  <span className="muted" style={{ fontSize: '0.82rem' }}>
                    Confidence: {Math.round(Number(cat.confidence || 0) * 100)}%
                  </span>
                </div>
                {cat.explanation && (
                  <p className="muted" style={{ margin: '0.25rem 0 0', fontSize: '0.83rem' }}>
                    {cat.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Suspicious Phrases / Evidence */}
      <div className="risk-section">
        <div className="section-label">Supporting Evidence Phrases</div>
        {analysis.suspiciousPhrases?.length > 0 ? (
          <div className="phrase-chips">
            {analysis.suspiciousPhrases.map((phrase) => (
              <span key={phrase} className={`phrase-chip chip-${level.toLowerCase()}`}>
                {phrase}
              </span>
            ))}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            No suspicious or coercive phrases detected.
          </p>
        )}
      </div>

      {/* Face Movement, Expression & Video Authenticity Signals (when present) */}
      {analysis.faceAuthenticity && (
        <div className="risk-section">
          <div className="section-label">
            Face Movement &amp; Expression Check (Face Risk: {analysis.faceAuthenticity.faceRiskScore ?? 0}/100
            {analysis.faceAuthenticity.emblemRiskScore
              ? ` • Emblem/Backdrop: ${analysis.faceAuthenticity.emblemRiskScore}/100`
              : ''}
            {!analysis.faceAuthenticity.applied ? ' • Not fused (no scam language)' : ' • Fused (+18% weight)'}
            )
          </div>
          {(analysis.faceAuthenticity.movementLevel || analysis.faceAuthenticity.expressionState) && (
            <div className="phrase-list" style={{ marginBottom: '0.5rem' }}>
              {analysis.faceAuthenticity.movementLevel && (
                <span className="phrase-chip chip-low">
                  Movement: {analysis.faceAuthenticity.movementLevel}
                </span>
              )}
              {analysis.faceAuthenticity.expressionState && (
                <span className="phrase-chip chip-low">
                  Expression: {analysis.faceAuthenticity.expressionState}
                </span>
              )}
            </div>
          )}
          {(analysis.faceAuthenticity.reasons?.length > 0 ||
            analysis.faceAuthenticity.observedReasons?.length > 0) && (
            <ul className="recommendation-list">
              {(analysis.faceAuthenticity.reasons?.length > 0
                ? analysis.faceAuthenticity.reasons
                : analysis.faceAuthenticity.observedReasons
              ).map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Explanation & Contextual Summary */}
      <div className="risk-section">
        <div className="section-label">Reason for Warning</div>
        <div className="explanation-box" style={{ flexDirection: 'column', gap: '0.4rem' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
            <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{analysis.summary || analysis.explanation}</span>
          </div>
          {analysis.summary && analysis.explanation && analysis.summary !== analysis.explanation && (
            <div className="muted" style={{ fontSize: '0.84rem', paddingLeft: '1.5rem' }}>
              {analysis.explanation}
            </div>
          )}
        </div>
      </div>

      {/* Approach Stages Detected (when multi-stage signals appear) */}
      {analysis.conversationContext?.approach_stages?.length > 0 && (
        <div className="risk-section">
          <div className="section-label">Coercion Approach Stages</div>
          <div className="phrase-chips">
            {analysis.conversationContext.approach_stages.map((st) => (
              <span key={st} className="pill pill-info" style={{ textTransform: 'capitalize' }}>
                {st.replaceAll('_', ' ')}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Recommended Actions */}
      <div className="risk-section">
        <div className="section-label">Recommended Safety Actions</div>
        <ul className="recommendation-list">
          {(analysis.recommendations || []).map((rec) => (
            <li key={rec}>{rec}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
