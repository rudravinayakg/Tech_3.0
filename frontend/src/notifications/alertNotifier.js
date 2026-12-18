/**
 * Browser Notification API wrapper for real-time scam warnings.
 */
export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return await Notification.requestPermission();
}

export function triggerScamBrowserNotification({ title, body }) {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title || 'WARNING: POSSIBLE DIGITAL ARREST SCAM', {
      body: body || 'Suspicious coercion or impersonation detected. Do not transfer money.',
      icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
      tag: 'coercion-shield-alert',
      requireInteraction: true
    });
    return true;
  } catch {
    return false;
  }
}
