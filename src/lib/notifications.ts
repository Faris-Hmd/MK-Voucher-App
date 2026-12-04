import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { registerPushTokenAPI, unregisterPushTokenAPI } from '../api';

// Show notifications as banners even while app is open in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let currentExpoPushToken: string | null = null;
let channelsConfigured = false;

export function getCurrentExpoPushToken(): string | null {
  return currentExpoPushToken;
}

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android' || channelsConfigured) return;
  try {
    await Notifications.setNotificationChannelAsync('router-alerts', {
      name: 'Router Alerts',
      description: 'Router offline, back online, and high temperature warnings',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#3b82f6',
      sound: 'default',
    });

    await Notifications.setNotificationChannelAsync('daily-sales', {
      name: 'Daily Sales Summary',
      description: 'Daily voucher sales and revenue recap',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#10b981',
      sound: 'default',
    });

    await Notifications.setNotificationChannelAsync('default', {
      name: 'General',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
    });

    channelsConfigured = true;
  } catch (err) {
    console.warn('[Push] Failed to configure Android notification channels:', err);
  }
}

export interface PushRegistrationResult {
  token: string | null;
  status: 'registered' | 'denied' | 'unsupported' | 'missing_fcm' | 'error';
  message?: string;
}

export async function registerForPushNotificationsAsync(): Promise<PushRegistrationResult> {
  try {
    await ensureAndroidNotificationChannels();

    if (!Device.isDevice) {
      return {
        token: null,
        status: 'unsupported',
        message: 'Push notifications require a physical device.',
      };
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return {
        token: null,
        status: 'denied',
        message: 'Notification permission was denied in system settings.',
      };
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      (Constants as any)?.easConfig?.projectId;

    if (!projectId) {
      return {
        token: null,
        status: 'error',
        message: 'EAS projectId is missing in app.json.',
      };
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes?.data || null;
    if (!token) {
      return {
        token: null,
        status: 'error',
        message: 'Could not obtain Expo push token.',
      };
    }

    currentExpoPushToken = token;
    return { token, status: 'registered' };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (msg.includes('FirebaseApp') || msg.includes('google-services')) {
      return {
        token: null,
        status: 'missing_fcm',
        message: 'Android FCM is not configured yet (add google-services.json and rebuild).',
      };
    }
    console.warn('[Push] Registration error:', msg);
    return {
      token: null,
      status: 'error',
      message: msg || 'Failed to register for push notifications.',
    };
  }
}

export async function syncPushTokenWithBackend(): Promise<PushRegistrationResult> {
  const result = await registerForPushNotificationsAsync();
  if (!result.token) return result;

  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Khartoum';
    const deviceName = Device.modelName || Device.deviceName || Platform.OS;
    await registerPushTokenAPI({
      token: result.token,
      platform: Platform.OS,
      deviceName,
      timezone,
    });
    return result;
  } catch (err: any) {
    console.warn('[Push] Failed to sync push token with VPS:', err?.message || err);
    return {
      token: result.token,
      status: 'error',
      message: err?.message || 'Failed to save push token on server.',
    };
  }
}

export async function unregisterPushTokenFromBackend(): Promise<void> {
  const token = currentExpoPushToken;
  currentExpoPushToken = null;
  if (!token) return;
  try {
    await unregisterPushTokenAPI(token);
  } catch (err: any) {
    console.warn('[Push] Failed to unregister push token:', err?.message || err);
  }
}

export interface NotificationTapPayload {
  type?: string;
  routerId?: string | null;
  tab?: 'home' | 'vouchers' | 'profiles' | 'revenue' | 'users' | 'settings';
}

let lastHandledNotificationId: string | null = null;

export function subscribeToNotificationTaps(
  onTap: (payload: NotificationTapPayload) => void
): () => void {
  let cancelled = false;

  const handleResponse = (response: Notifications.NotificationResponse | null) => {
    if (cancelled || !response) return;
    const notifId = response.notification?.request?.identifier ?? null;
    if (notifId && notifId === lastHandledNotificationId) return;
    const data = (response.notification?.request?.content?.data || {}) as NotificationTapPayload;
    if (data && (data.type || data.routerId || data.tab)) {
      if (notifId) lastHandledNotificationId = notifId;
      onTap(data);
    }
  };

  const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);

  // Also check if app was cold-started by tapping a notification
  Notifications.getLastNotificationResponseAsync()
    .then(handleResponse)
    .catch(() => {});

  return () => {
    cancelled = true;
    sub.remove();
  };
}
