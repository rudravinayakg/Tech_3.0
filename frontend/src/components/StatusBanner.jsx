import { useShield } from '../context/ShieldContext';

export default function StatusBanner() {
  const { protectionOn, notifPermission, enableNotifications } = useShield();

  return (
    <div className={`status-banner ${protectionOn ? 'on' : 'off'}`}>
      <div>
        <strong>Shield Status:</strong>{' '}
        {protectionOn ? 'Protection ON (Active Session)' : 'Protection OFF (On-Demand Analysis Ready)'}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <span style={{ fontSize: '0.82rem' }}>
          Notifications: <strong>{notifPermission}</strong>
        </span>
        {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
          <button type="button" className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }} onClick={enableNotifications}>
            Enable Alerts
          </button>
        )}
      </div>
    </div>
  );
}
