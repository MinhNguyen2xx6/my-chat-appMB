import { PermissionsAndroid, Platform } from 'react-native';
import * as usersApi from './api/users';

let currentFcmToken: string | null = null;

type MessagingModule = () => {
  requestPermission: () => Promise<number>;
  getToken: () => Promise<string>;
  onTokenRefresh: (cb: (token: string) => void) => () => void;
  onMessage: (cb: (remoteMessage: any) => void) => () => void;
  onNotificationOpenedApp: (cb: (remoteMessage: any) => void) => () => void;
  getInitialNotification: () => Promise<any>;
};

const loadMessaging = (): MessagingModule | null => {
  try {
    // Nạp động để không làm lỗi build/runtime nếu máy chưa cài @react-native-firebase/messaging
    const mod = require('@react-native-firebase/messaging');
    return (mod?.default || mod) as MessagingModule;
  } catch {
    return null;
  }
};

export const isFcmAvailable = (): boolean => loadMessaging() !== null;

const requestNotificationPermission = async (
  messaging: MessagingModule,
): Promise<boolean> => {
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
      }
    }
    const authStatus = await messaging().requestPermission();
    // AUTHORIZED = 1, PROVISIONAL = 2
    return authStatus === 1 || authStatus === 2;
  } catch {
    return false;
  }
};

const isCallEndedPush = (remoteMessage: any): boolean => {
  const type = String(remoteMessage?.data?.type || '');
  return (
    type === 'call_ended' ||
    type === 'call_cancelled' ||
    type === 'call_missed' ||
    type === 'call_rejected'
  );
};

const isCallPush = (remoteMessage: any): boolean => {
  const data = remoteMessage?.data;
  if (!data || isCallEndedPush(remoteMessage)) return false;
  return (
    data.type === 'incoming_call' ||
    data.type === 'call' ||
    Boolean(data.callId)
  );
};

/**
 * Khởi tạo FCM sau khi phiên đăng nhập sẵn sàng:
 * - Xin quyền thông báo
 * - Đăng ký token lên POST /api/users/me/fcm-token
 * - Lắng nghe refresh token & thông báo cuộc gọi đến
 */
export const initFcm = (
  onIncomingCallPush?: (data?: Record<string, any>) => void,
  onCallEndedPush?: (data?: Record<string, any>) => void,
): (() => void) => {
  const messaging = loadMessaging();
  if (!messaging) {
    if (__DEV__) {
      console.log(
        '[FCM] Chưa cài @react-native-firebase/messaging, bỏ qua đăng ký push.',
      );
    }
    return () => {};
  }

  let cancelled = false;
  let unsubTokenRefresh: (() => void) | null = null;
  let unsubOnMessage: (() => void) | null = null;
  let unsubOnOpened: (() => void) | null = null;

  (async () => {
    try {
      const allowed = await requestNotificationPermission(messaging);
      if (!allowed || cancelled) return;

      const token = await messaging().getToken();
      if (token && !cancelled) {
        currentFcmToken = token;
        const platform = Platform.OS === 'ios' ? 'ios' : 'android';
        await usersApi.registerFcmToken(token, platform);
      }

      if (cancelled) return;

      unsubTokenRefresh = messaging().onTokenRefresh((newToken: string) => {
        if (!newToken) return;
        currentFcmToken = newToken;
        const platform = Platform.OS === 'ios' ? 'ios' : 'android';
        usersApi.registerFcmToken(newToken, platform).catch(() => {});
      });

      unsubOnMessage = messaging().onMessage((remoteMessage: any) => {
        if (isCallEndedPush(remoteMessage)) {
          onCallEndedPush?.(remoteMessage?.data);
        } else if (isCallPush(remoteMessage)) {
          onIncomingCallPush?.(remoteMessage?.data);
        }
      });

      unsubOnOpened = messaging().onNotificationOpenedApp(
        (remoteMessage: any) => {
          if (isCallEndedPush(remoteMessage)) {
            onCallEndedPush?.(remoteMessage?.data);
          } else if (isCallPush(remoteMessage)) {
            onIncomingCallPush?.(remoteMessage?.data);
          }
        },
      );

      const initialMsg = await messaging().getInitialNotification();
      if (initialMsg && isCallPush(initialMsg) && !cancelled) {
        onIncomingCallPush?.(initialMsg?.data);
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('[FCM] Lỗi khởi tạo FCM:', err);
      }
    }
  })();

  return () => {
    cancelled = true;
    unsubTokenRefresh?.();
    unsubOnMessage?.();
    unsubOnOpened?.();
  };
};

/**
 * Hủy đăng ký FCM token trên server trước khi đăng xuất.
 */
export const unregisterFcmOnSignOut = async (): Promise<void> => {
  try {
    let token = currentFcmToken;
    if (!token) {
      const messaging = loadMessaging();
      if (messaging) {
        token = await messaging().getToken();
      }
    }
    if (token) {
      await usersApi.unregisterFcmToken(token);
    }
  } catch (err) {
    if (__DEV__) {
      console.warn('[FCM] Không thể hủy FCM token khi đăng xuất:', err);
    }
  } finally {
    currentFcmToken = null;
  }
};
