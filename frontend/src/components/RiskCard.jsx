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
          <span>35 (Medium)</span>
          <span>70 (High)</span>
          <span>100</span>
        </div>
      </div>

      {/* Transcript */}
      <div className="risk-section">
        <div className="section-label">Analyzed Transcript</div>
        <div className="transcript-quote">
          &ldquo;{analysis.transcript || 'No transcript provided'}&rdquo;
        </div>
      </div>

      {/* Suspicious Phrases */}
      <div className="risk-section">
        <div className="section-label">Suspicious Phrases Detected</div>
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

      {/* Explanation */}
      <div className="risk-section">
        <div className="section-label">Reason for Warning</div>
        <div className="explanation-box">
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{analysis.explanation}</span>
        </div>
      </div>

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
