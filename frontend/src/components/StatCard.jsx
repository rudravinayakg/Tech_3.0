export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = 'navy',
  actionLabel,
  onAction,
}) {
  return (
    <div className={`card stat-card stat-tone-${tone}`}>
      <div className="stat-card-top">
        <div>
          <div className="stat-label">{title}</div>
          <div className="stat-value">{value}</div>
        </div>
        {Icon && (
          <div className={`stat-icon-wrap tone-bg-${tone}`}>
            <Icon size={22} />
          </div>
        )}
      </div>
      {subtitle && <div className="stat-sub">{subtitle}</div>}
      {actionLabel && onAction && (
        <button type="button" className="btn btn-outline btn-sm" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
