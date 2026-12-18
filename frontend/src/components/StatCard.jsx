import Icon from './Icon';

export default function StatCard({ label, value, hint, icon, tone = 'default', loading = false }) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon">
          <Icon name={icon} size={20} />
        </span>
      </div>
      {loading ? (
        <div className="skeleton skeleton-value" />
      ) : (
        <div className="stat-value">{value}</div>
      )}
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}
