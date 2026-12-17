export default function RiskGauge({ score = 0, level = 'Low' }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const color =
    level === 'High' ? '#ef4444' : level === 'Medium' ? '#f59e0b' : '#22c55e';
  const badgeClass =
    level === 'High' ? 'badge-high' : level === 'Medium' ? 'badge-medium' : 'badge-low';

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
      <svg width="144" height="144" viewBox="0 0 144 144" aria-label={`Risk score ${clamped} out of 100`}>
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke="#0f2347"
          strokeWidth="12"
        />
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 72 72)"
        />
        <text
          x="72"
          y="69"
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="28"
          fontWeight="800"
        >
          {clamped}
        </text>
        <text x="72" y="90" textAnchor="middle" fill="#94a3b8" fontSize="11">
          / 100 RISK
        </text>
      </svg>

      <div>
        <span className={`badge ${badgeClass}`}>{level} Risk</span>
        <p className="muted" style={{ marginTop: '0.6rem', maxWidth: '300px' }}>
          Heuristic risk severity index (0–100) based on combined threat patterns. Separate from per-category detection confidence.
        </p>
      </div>
    </div>
  );
}
