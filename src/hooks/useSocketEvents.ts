import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  isAuthError,
  refreshAccessToken,
} from '../services/api/client';
import {
  connectSocket,
  disconnectSocket,
  refreshSocketAuth,
} from '../services/socket';
import {
  registerCallKeepListeners,
  setupCallKeep,
} from '../services/callKeep';
import { initFcm } from '../services/fcm';
import { useAuthStore } from '../store/useAuthStore';
import { useBackupStore } from '../store/useBackupStore';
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

    let syncJitterTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshingOnSocketAuth = false;

    const onConnect = () => {
      useAuthStore.setState({ isOffline: false });
      // Chống reconnect storm khi server restart: rải ngẫu nhiên syncAll 0..1500ms
      if (syncJitterTimer) {
        clearTimeout(syncJitterTimer);
      }
      const jitterMs = Math.floor(Math.random() * 1500);
      syncJitterTimer = setTimeout(() => {
        syncJitterTimer = null;
        useChatStore.getState().syncAll();
        useCallStore.getState().checkPendingCall();
      }, jitterMs);
      useCallStore.getState().resumeCallIfActive();
    };

    const onConnectError = (err?: any) => {
      const msg = String(err?.message || '').toLowerCase();
      const isUnauthorized =
        msg.includes('unauthorized') ||
        msg.includes('jwt') ||
        msg.includes('token') ||
        msg.includes('401') ||
        msg.includes('expired');

      if (isUnauthorized && !refreshingOnSocketAuth) {
        refreshingOnSocketAuth = true;
        refreshAccessToken()
          .then(() => {
            refreshSocketAuth();
          })
          .catch((refreshErr) => {
            if (!isAuthError(refreshErr)) {
              useAuthStore.setState({ isOffline: true });
            }
          })
          .finally(() => {
            refreshingOnSocketAuth = false;
          });
        return;
      }

      useAuthStore.setState({ isOffline: true });
    };

    // Lắng nghe tin nhắn mới từ server
    const onNewMessage = (data: { conversationId: string; message: any }) => {
      if (data?.conversationId && data?.message) {
        handleIncomingMessage(data.conversationId, data.message);
      }
    };

    const onTyping = (data: {
      conversationId?: string;
      userId?: string;
      isTyping?: boolean;
      displayName?: string;
    }) => {
      if (data?.conversationId && data?.userId) {
        useChatStore
          .getState()
          .handleTypingEvent(
            String(data.conversationId),
            String(data.userId),
            Boolean(data.isTyping),
            data.displayName,
          );
      }
    };

    const onMessageSeen = (data: {
      conversationId?: string;
      userId?: string;
      readerId?: string;
    }) => {
      if (data?.conversationId) {
        useChatStore
          .getState()
          .handleMessageSeen(
            String(data.conversationId),
            data.userId || data.readerId
              ? String(data.userId || data.readerId)
              : undefined,
          );
      }
    };

    const onMessageUpdated = (data: {
      conversationId?: string;
      message?: any;
    }) => {
      const convId = data?.conversationId || data?.message?.conversation;
      if (convId && data?.message) {
        useChatStore
          .getState()
          .handleMessageUpdated(String(convId), data.message);
      }
    };

    const onMessageRecalled = (data: {
      conversationId?: string;
      messageId?: string;
      message?: any;
    }) => {
      const convId = data?.conversationId || data?.message?.conversation;
      const msgId = data?.messageId || data?.message?._id || data?.message?.id;
      if (convId && msgId) {
        useChatStore
          .getState()
          .handleMessageRecalled(String(convId), String(msgId));
      }
    };

    const onMessageReaction = (data: {
      conversationId?: string;
      messageId?: string;
      reactions?: any;
      message?: any;
    }) => {
      const convId = data?.conversationId || data?.message?.conversation;
      const msgId = data?.messageId || data?.message?._id || data?.message?.id;
      const reactions = data?.reactions ?? data?.message?.reactions;
      if (convId && msgId && reactions !== undefined) {
        useChatStore
          .getState()
          .handleMessageReaction(String(convId), String(msgId), reactions);
      }
    };

    const onConvDeleted = (data: { conversationId?: string }) => {
      if (data?.conversationId) {
        useChatStore
          .getState()
          .removeConversationFromSocket(String(data.conversationId));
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
    const onCallPeerDisconnected = (payload: any) => {
      useCallStore.getState().handlePeerDisconnected(payload);
    };
    const onCallPeerReconnected = (payload: any) => {
      useCallStore.getState().handlePeerReconnected(payload);
    };
    const onCallEnded = (payload: any) => {
      useCallStore.getState().handleCallEnded(payload);
    };

    // Sự kiện Sao lưu & Khôi phục
    const onBackupProgress = (payload: any) => {
      useBackupStore.getState().handleBackupProgress(payload);
    };
    const onBackupCompleted = (payload: any) => {
      useBackupStore.getState().handleBackupCompleted(payload);
    };
    const onBackupFailed = (payload: any) => {
      useBackupStore.getState().handleBackupFailed(payload);
    };
    const onBackupCancelled = (payload: any) => {
      useBackupStore.getState().handleBackupCancelled(payload);
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('message:new', onNewMessage);
    socket.on('typing', onTyping);
    socket.on('message:seen', onMessageSeen);
    socket.on('message:updated', onMessageUpdated);
    socket.on('message:recalled', onMessageRecalled);
    socket.on('message:reaction', onMessageReaction);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('conversation:created', onConvCreated);
    socket.on('conversation:updated', onConvUpdated);
    socket.on('conversation:deleted', onConvDeleted);
    socket.on('conversation:member_added', onConvMemberAdded);
    socket.on('conversation:member_removed', onConvMemberRemoved);
    socket.on('conversation:member_left', onConvMemberLeft);
    socket.on('call:incoming', onCallIncoming);
    socket.on('call:accepted', onCallAccepted);
    socket.on('call:offer', onCallOffer);
    socket.on('call:answer', onCallAnswer);
    socket.on('call:ice-candidate', onCallIceCandidate);
    socket.on('call:media_state', onCallMediaState);
    socket.on('call:peer_disconnected', onCallPeerDisconnected);
    socket.on('call:peer_reconnected', onCallPeerReconnected);
    socket.on('call:ended', onCallEnded);
    socket.on('call:rejected', onCallEnded);
    socket.on('call:cancelled', onCallEnded);
    socket.on('call:missed', onCallEnded);
    socket.on('call:timeout', onCallEnded);
    socket.on('call:answered_elsewhere', onCallEnded);
    socket.on('backup:progress', onBackupProgress);
    socket.on('backup:completed', onBackupCompleted);
    socket.on('backup:failed', onBackupFailed);
    socket.on('backup:cancelled', onBackupCancelled);

    return () => {
      if (syncJitterTimer) {
        clearTimeout(syncJitterTimer);
      }
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('message:new', onNewMessage);
      socket.off('typing', onTyping);
      socket.off('message:seen', onMessageSeen);
      socket.off('message:updated', onMessageUpdated);
      socket.off('message:recalled', onMessageRecalled);
      socket.off('message:reaction', onMessageReaction);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('conversation:created', onConvCreated);
      socket.off('conversation:updated', onConvUpdated);
      socket.off('conversation:deleted', onConvDeleted);
      socket.off('conversation:member_added', onConvMemberAdded);
      socket.off('conversation:member_removed', onConvMemberRemoved);
      socket.off('conversation:member_left', onConvMemberLeft);
      socket.off('call:incoming', onCallIncoming);
      socket.off('call:accepted', onCallAccepted);
      socket.off('call:offer', onCallOffer);
      socket.off('call:answer', onCallAnswer);
      socket.off('call:ice-candidate', onCallIceCandidate);
      socket.off('call:media_state', onCallMediaState);
      socket.off('call:peer_disconnected', onCallPeerDisconnected);
      socket.off('call:peer_reconnected', onCallPeerReconnected);
      socket.off('call:ended', onCallEnded);
      socket.off('call:rejected', onCallEnded);
      socket.off('call:cancelled', onCallEnded);
      socket.off('call:missed', onCallEnded);
      socket.off('call:timeout', onCallEnded);
      socket.off('call:answered_elsewhere', onCallEnded);
      socket.off('backup:progress', onBackupProgress);
      socket.off('backup:completed', onBackupCompleted);
      socket.off('backup:failed', onBackupFailed);
      socket.off('backup:cancelled', onBackupCancelled);
    };
  }, [userId, isSessionReady, handleIncomingMessage, handlePresenceUpdate]);

  // 1b. Đăng ký FCM token, CallKeep & lắng nghe push đánh thức cuộc gọi đến
  useEffect(() => {
    if (!userId || !isSessionReady) {
      return;
    }

    setupCallKeep().catch(() => {});
    const cleanupCallKeep = registerCallKeepListeners({
      onAnswer: () => {
        const callState = useCallStore.getState();
        if (callState.status === 'ringing') {
          callState.acceptCall();
        } else if (callState.status === 'idle') {
          callState.checkPendingCall().then(() => {
            if (useCallStore.getState().status === 'ringing') {
              useCallStore.getState().acceptCall();
            }
          });
        }
      },
      onEnd: () => {
        const callState = useCallStore.getState();
        if (callState.status !== 'idle') {
          callState.endCall();
        }
      },
    });

    const cleanupFcm = initFcm(
      (data) => {
        const callState = useCallStore.getState();
        if (data?.callId && callState.status === 'idle') {
          callState.receiveIncomingCall(data);
        }
        callState.checkPendingCall();
      },
      (data) => {
        useCallStore.getState().handleCallEnded(data);
      },
    );

    return () => {
      cleanupCallKeep();
      cleanupFcm();
    };
  }, [userId, isSessionReady]);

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
          useCallStore.getState().checkPendingCall();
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
