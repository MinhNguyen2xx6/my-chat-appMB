import { Platform } from 'react-native';

let isSetup = false;
let activeCallKeepUuid: string | null = null;

const loadCallKeep = (): any => {
  try {
    const mod = require('react-native-callkeep');
    return mod?.default || mod;
  } catch {
    return null;
  }
};

// Tạo UUID v4 hợp lệ từ callId bất kỳ (CallKeep yêu cầu định dạng UUID)
const toValidUuid = (seed?: string): string => {
  if (
    seed &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seed)
  ) {
    return seed;
  }
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else if (i === 19) {
      out += hex[(Math.floor(Math.random() * 4) + 8) & 0xf];
    } else {
      out += hex[Math.floor(Math.random() * 16)];
    }
  }
  return out;
};

export const setupCallKeep = async (): Promise<boolean> => {
  if (isSetup) return true;
  const RNCallKeep = loadCallKeep();
  if (!RNCallKeep?.setup) return false;

  try {
    await RNCallKeep.setup({
      ios: {
        appName: 'MyChat',
      },
      android: {
        alertTitle: 'Cấp quyền cuộc gọi',
        alertDescription:
          'MyChat cần quyền hiển thị thông báo cuộc gọi đến trên thiết bị của bạn.',
        cancelButton: 'Hủy',
        okButton: 'Đồng ý',
        additionalPermissions: [],
        selfManaged: true,
        foregroundService: {
          channelId: 'com.mychat.calls',
          channelName: 'Cuộc gọi MyChat',
          notificationTitle: 'Cuộc gọi MyChat đang diễn ra',
        },
      },
    });
    if (Platform.OS === 'android' && RNCallKeep.setAvailable) {
      RNCallKeep.setAvailable(true);
    }
    isSetup = true;
    return true;
  } catch (err) {
    if (__DEV__) {
      console.warn('[CallKeep] setup error:', err);
    }
    return false;
  }
};

export const displayIncomingCallUi = async (params: {
  callId?: string;
  callerName?: string;
  handle?: string;
  hasVideo?: boolean;
}): Promise<string | null> => {
  const RNCallKeep = loadCallKeep();
  if (!RNCallKeep?.displayIncomingCall) return null;

  await setupCallKeep();
  const uuid = toValidUuid(params.callId);
  activeCallKeepUuid = uuid;

  try {
    RNCallKeep.displayIncomingCall(
      uuid,
      params.handle || 'MyChat',
      params.callerName || 'Người dùng MyChat',
      'generic',
      Boolean(params.hasVideo),
    );
    return uuid;
  } catch (err) {
    if (__DEV__) {
      console.warn('[CallKeep] displayIncomingCall error:', err);
    }
    return null;
  }
};

export const endAllCallKeepCalls = (): void => {
  const RNCallKeep = loadCallKeep();
  if (!RNCallKeep) return;
  try {
    if (activeCallKeepUuid && RNCallKeep.endCall) {
      RNCallKeep.endCall(activeCallKeepUuid);
    }
    if (RNCallKeep.endAllCalls) {
      RNCallKeep.endAllCalls();
    }
  } catch {
    // ignore
  } finally {
    activeCallKeepUuid = null;
  }
};

export const registerCallKeepListeners = (handlers: {
  onAnswer?: () => void;
  onEnd?: () => void;
}): (() => void) => {
  const RNCallKeep = loadCallKeep();
  if (!RNCallKeep?.addEventListener) {
    return () => {};
  }

  const onAnswerCall = () => {
    try {
      if (activeCallKeepUuid && RNCallKeep.setCurrentCallActive) {
        RNCallKeep.setCurrentCallActive(activeCallKeepUuid);
      }
      if (RNCallKeep.backToForeground) {
        RNCallKeep.backToForeground();
      }
    } catch {
      // ignore
    }
    handlers.onAnswer?.();
  };

  const onEndCall = () => {
    activeCallKeepUuid = null;
    handlers.onEnd?.();
  };

  RNCallKeep.addEventListener('answerCall', onAnswerCall);
  RNCallKeep.addEventListener('endCall', onEndCall);

  return () => {
    try {
      RNCallKeep.removeEventListener('answerCall', onAnswerCall);
      RNCallKeep.removeEventListener('endCall', onEndCall);
    } catch {
      // ignore
    }
  };
};
