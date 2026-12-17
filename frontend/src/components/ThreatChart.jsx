export default function ThreatChart({ categories = [] }) {
  if (!categories.length) {
    return (
      <div className="muted">
        No threat categories detected yet. Submit text, live speech, or audio to visualize threat confidence scores.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {categories.map((cat) => {
        const pct = Math.round((cat.confidence || 0) * 100);
        const barColor =
          cat.severity === 'high' ? '#ef4444' : cat.severity === 'medium' ? '#f59e0b' : '#38bdf8';

        return (
          <div key={cat.category}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.88rem',
                marginBottom: '0.3rem',
                gap: '0.5rem'
              }}
            >
              <strong>{cat.label}</strong>
              <span style={{ color: barColor, fontWeight: 700 }}>
                {pct}% confidence
              </span>
            </div>
            <div className="chart-bar-track">
              <div
                className="chart-bar-fill"
                style={{ width: `${pct}%`, background: barColor }}
              />
            </div>
            <div className="muted" style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>
              {cat.explanation}
              {cat.matchedPhrases?.length > 0 && (
                <span>
                  {' '}
                  Matched: <code>{cat.matchedPhrases.join(', ')}</code>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
