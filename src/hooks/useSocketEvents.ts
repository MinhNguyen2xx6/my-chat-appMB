import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  connectSocket,
  disconnectSocket,
  refreshSocketAuth,
} from '../services/socket';
import { useAuthStore } from '../store/useAuthStore';
import { useChatStore } from '../store/useChatStore';
import { flushChatCache } from '../utils/cache';

const RETRY_DELAYS_MS = [4000, 8000, 15000, 20000];

export const useSocketEvents = () => {
  const userId = useAuthStore((s) => s.user?._id ?? null);
  const isSessionReady = useAuthStore((s) => s.isSessionReady);
  const handleIncomingMessage = useChatStore((s) => s.handleIncomingMessage);
  const handlePresenceUpdate = useChatStore((s) => s.handlePresenceUpdate);

  // 1. Kết nối socket khi phiên đăng nhập đã sẵn sàng & đồng bộ lại mỗi khi kết nối/reconnect thành công
  useEffect(() => {
    if (!userId) {
      disconnectSocket();
      return;
    }

    if (!isSessionReady) {
      return;
    }

    const socket = connectSocket();
    if (!socket) {
      return;
    }

    const onConnect = () => {
      useAuthStore.setState({ isOffline: false });
      // Khi có mạng / socket kết nối lại -> đồng bộ hội thoại & tin nhắn bị lỡ
      useChatStore.getState().syncAll();
    };

    const onConnectError = () => {
      useAuthStore.setState({ isOffline: true });
    };

    // Lắng nghe tin nhắn mới từ server
    const onNewMessage = (data: { conversationId: string; message: any }) => {
      if (data?.conversationId && data?.message) {
        handleIncomingMessage(data.conversationId, data.message);
      }
    };

    // Lắng nghe cập nhật trạng thái online/offline
    const onPresenceUpdate = (data: {
      userId: string;
      online: boolean;
      lastSeenAt?: string;
    }) => {
      if (data?.userId) {
        handlePresenceUpdate(data.userId, data.online, data.lastSeenAt);
      }
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('message:new', onNewMessage);
    socket.on('presence:update', onPresenceUpdate);

    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('message:new', onNewMessage);
      socket.off('presence:update', onPresenceUpdate);
    };
  }, [userId, isSessionReady, handleIncomingMessage, handlePresenceUpdate]);

  // 2. Xử lý vòng đời ứng dụng: ghi cache ngay khi ẩn app, đồng bộ lại khi quay lại foreground
  useEffect(() => {
    if (!userId) {
      return;
    }

    let prevState: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushChatCache();
      } else if (nextState === 'active' && prevState !== 'active') {
        const auth = useAuthStore.getState();
        if (!auth.isSessionReady) {
          auth.syncSession();
        } else {
          refreshSocketAuth();
          useChatStore.getState().syncAll();
        }
      }
      prevState = nextState;
    });

    return () => {
      sub.remove();
    };
  }, [userId]);

  // 3. Nếu mở app lúc mất mạng (có user cache nhưng chưa refresh được token),
  // tự động thử kết nối lại theo backoff để đồng bộ ngay khi có mạng
  useEffect(() => {
    if (!userId || isSessionReady) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRetry = () => {
      if (cancelled) {
        return;
      }
      const delay =
        RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
      attempt += 1;

      timer = setTimeout(async () => {
        if (cancelled) {
          return;
        }
        if (AppState.currentState === 'active') {
          const ok = await useAuthStore.getState().syncSession();
          if (ok || cancelled) {
            return;
          }
        }
        scheduleRetry();
      }, delay);
    };

    scheduleRetry();

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [userId, isSessionReady]);
};
