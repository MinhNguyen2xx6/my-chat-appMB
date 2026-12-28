/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './src/App'; // Trỏ vào src/App.tsx thay vì ./App
import { name as appName } from './app.json';
import {
  displayIncomingCallUi,
  endAllCallKeepCalls,
} from './src/services/callKeep';

// Đăng ký FCM background handler ở top-level để đánh thức thông báo cuộc gọi đến khi app ở nền / bị đóng
try {
  const messagingMod = require('@react-native-firebase/messaging');
  const messaging = messagingMod?.default || messagingMod;
  if (typeof messaging === 'function') {
    messaging().setBackgroundMessageHandler(async (remoteMessage) => {
      const data = remoteMessage?.data || {};
      const type = String(data.type || '');
      if (
        type === 'call_ended' ||
        type === 'call_cancelled' ||
        type === 'call_missed' ||
        type === 'call_rejected'
      ) {
        endAllCallKeepCalls();
        return;
      }
      if (type === 'incoming_call' || type === 'call' || Boolean(data.callId)) {
        await displayIncomingCallUi({
          callId: data.callId ? String(data.callId) : undefined,
          callerName:
            data.callerName ||
            data.displayName ||
            remoteMessage?.notification?.title ||
            'Người dùng MyChat',
          handle: data.callerUsername || data.conversationId || 'MyChat',
          hasVideo: data.mediaType === 'video',
        });
      }
    });
  }
} catch {
  // Bỏ qua nếu môi trường không hỗ trợ Firebase Messaging
}

AppRegistry.registerComponent(appName, () => App);
