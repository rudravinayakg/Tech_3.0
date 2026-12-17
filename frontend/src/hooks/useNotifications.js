import { useCallback, useState } from 'react';
import {
  isNotificationSupported,
  requestNotificationPermission,
  triggerScamBrowserNotification
} from '../notifications/alertNotifier';

export function useNotifications() {
  const [permission, setPermission] = useState(
    isNotificationSupported() ? Notification.permission : 'unsupported'
  );

  const enableNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setPermission(result);
    return result;
  }, []);

  const notifyScam = useCallback((payload) => {
    return triggerScamBrowserNotification(payload);
  }, []);

  return {
    supported: isNotificationSupported(),
    permission,
    enableNotifications,
    notifyScam
  };
}
