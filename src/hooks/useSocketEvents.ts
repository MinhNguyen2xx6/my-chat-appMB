import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  connectSocket,
  disconnectSocket,
  refreshSocketAuth,
} from '../services/socket';
import { useAuthStore } from '../store/useAuthStore';
import { useCallStore } from '../store/useCallStore';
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
      useCallStore.getState().resetCall();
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

    // Sự kiện nhóm realtime
    const onConvCreated = (data: { conversation?: any }) => {
      if (data?.conversation) {
        useChatStore.getState().upsertConversationFromSocket(data.conversation);
      }
    };

    const onConvUpdated = (data: { conversation?: any }) => {
      if (data?.conversation) {
        useChatStore.getState().upsertConversationFromSocket(data.conversation);
      }
    };

    const onConvMemberAdded = (data: { conversation?: any }) => {
      if (data?.conversation) {
        useChatStore.getState().upsertConversationFromSocket(data.conversation);
      }
    };

    const onConvMemberRemoved = (data: {
      conversationId?: string;
      conversation?: any;
    }) => {
      if (data?.conversation) {
        useChatStore.getState().upsertConversationFromSocket(data.conversation);
      } else if (data?.conversationId) {
        useChatStore
          .getState()
          .removeConversationFromSocket(String(data.conversationId));
      }
    };

    const onConvMemberLeft = (data: {
      conversationId?: string;
      conversation?: any;
    }) => {
      if (data?.conversation) {
        useChatStore.getState().upsertConversationFromSocket(data.conversation);
      } else if (data?.conversationId) {
        useChatStore
          .getState()
          .removeConversationFromSocket(String(data.conversationId));
      }
    };

    // Sự kiện cuộc gọi WebRTC 1-1
    const onCallIncoming = (payload: any) => {
      useCallStore.getState().receiveIncomingCall(payload);
    };
    const onCallAccepted = (payload: any) => {
      useCallStore.getState().handleCallAccepted(payload);
    };
    const onCallOffer = (payload: any) => {
      useCallStore.getState().handleCallOffer(payload);
    };
    const onCallAnswer = (payload: any) => {
      useCallStore.getState().handleCallAnswer(payload);
    };
    const onCallIceCandidate = (payload: any) => {
      useCallStore.getState().handleIceCandidate(payload);
    };
    const onCallMediaState = (payload: any) => {
      useCallStore.getState().handlePeerMediaState(payload);
    };
    const onCallEnded = (payload: any) => {
      useCallStore.getState().handleCallEnded(payload);
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('message:new', onNewMessage);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('conversation:created', onConvCreated);
    socket.on('conversation:updated', onConvUpdated);
    socket.on('conversation:member_added', onConvMemberAdded);
    socket.on('conversation:member_removed', onConvMemberRemoved);
    socket.on('conversation:member_left', onConvMemberLeft);
    socket.on('call:incoming', onCallIncoming);
    socket.on('call:accepted', onCallAccepted);
    socket.on('call:offer', onCallOffer);
    socket.on('call:answer', onCallAnswer);
    socket.on('call:ice-candidate', onCallIceCandidate);
    socket.on('call:media_state', onCallMediaState);
    socket.on('call:ended', onCallEnded);
    socket.on('call:answered_elsewhere', onCallEnded);

    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('message:new', onNewMessage);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('conversation:created', onConvCreated);
      socket.off('conversation:updated', onConvUpdated);
      socket.off('conversation:member_added', onConvMemberAdded);
      socket.off('conversation:member_removed', onConvMemberRemoved);
      socket.off('conversation:member_left', onConvMemberLeft);
      socket.off('call:incoming', onCallIncoming);
      socket.off('call:accepted', onCallAccepted);
      socket.off('call:offer', onCallOffer);
      socket.off('call:answer', onCallAnswer);
      socket.off('call:ice-candidate', onCallIceCandidate);
      socket.off('call:media_state', onCallMediaState);
      socket.off('call:ended', onCallEnded);
      socket.off('call:answered_elsewhere', onCallEnded);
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
