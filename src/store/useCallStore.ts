import { Alert } from 'react-native';
import { create } from 'zustand';
import { MediaStream } from 'react-native-webrtc';
import * as callsApi from '../services/api/calls';
import { getSocket } from '../services/socket';
import { webrtcService } from '../services/webrtc';
import { requestCallPermissions } from '../utils/permissions';
import { resolveMediaUrl } from '../utils/url';

export type CallStatus =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'connecting'
  | 'connected';

export interface CallPeer {
  id: string;
  name: string;
  avatarUrl?: string;
}

interface CallStoreState {
  status: CallStatus;
  callId: string | null;
  conversationId: string | null;
  mediaType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming' | null;
  peer: CallPeer | null;
  iceServers: any[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micEnabled: boolean;
  camEnabled: boolean;
  speakerOn: boolean;
  peerMicEnabled: boolean;
  peerCamEnabled: boolean;
  connectedAt: number | null;
  statusMessage: string;
  iceState: string;

  startCall: (params: {
    conversationId: string;
    mediaType: 'audio' | 'video';
    peer: CallPeer;
  }) => Promise<void>;
  receiveIncomingCall: (payload: any) => void;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMic: () => void;
  toggleCam: () => Promise<void>;
  toggleSpeaker: () => void;
  switchCamera: () => void;

  // Socket signaling handlers
  handleCallAccepted: (payload: { callId: string }) => Promise<void>;
  handleCallOffer: (payload: { callId: string; sdp: any }) => Promise<void>;
  handleCallAnswer: (payload: { callId: string; sdp: any }) => Promise<void>;
  handleIceCandidate: (payload: { callId: string; candidate: any }) => Promise<void>;
  handlePeerMediaState: (payload: {
    callId: string;
    micEnabled: boolean;
    camEnabled: boolean;
  }) => void;
  handlePeerDisconnected: (payload?: { callId?: string }) => void;
  handlePeerReconnected: (payload?: { callId?: string }) => void;
  checkPendingCall: () => Promise<void>;
  resumeCallIfActive: () => void;
  handleCallEnded: (payload?: { callId?: string; reason?: string }) => void;
  resetCall: () => void;
}

const INITIAL_CALL_STATE = {
  status: 'idle' as CallStatus,
  callId: null,
  conversationId: null,
  mediaType: 'audio' as 'audio' | 'video',
  direction: null as 'outgoing' | 'incoming' | null,
  peer: null,
  iceServers: [] as any[],
  localStream: null,
  remoteStream: null,
  micEnabled: true,
  camEnabled: true,
  speakerOn: false,
  peerMicEnabled: true,
  peerCamEnabled: true,
  connectedAt: null,
  statusMessage: '',
  iceState: 'new',
};

let lastIceRestartAt = 0;

const loadInCallManager = (): any => {
  // Chưa cài react-native-incall-manager trong package.json.
  // Không dùng require('<gói chưa cài>') vì Metro 0.81 làm lệch _dependencyMap khi bundle release.
  return null;
};

const startAudioSession = (mediaType: 'audio' | 'video') => {
  const icm = loadInCallManager();
  if (!icm) return;
  try {
    icm.start({ media: mediaType });
    icm.setForceSpeakerphoneOn(mediaType === 'video');
  } catch {
    // ignore
  }
};

const stopAudioSession = () => {
  const icm = loadInCallManager();
  if (!icm) return;
  try {
    icm.stop();
  } catch {
    // ignore
  }
};

const triggerIceRestartWithFreshTurn = async (cid: string) => {
  try {
    const { data } = await callsApi.getIceServers();
    const freshServers = data?.iceServers;
    if (Array.isArray(freshServers) && freshServers.length > 0) {
      useCallStore.setState({ iceServers: freshServers });
    }
  } catch {
    // Dùng tiếp iceServers hiện tại nếu không làm mới được
  }
  const offer = await webrtcService.restartIce();
  if (offer && useCallStore.getState().callId === cid) {
    getSocket()?.emit('call:offer', { callId: cid, sdp: offer });
  }
};

export const useCallStore = create<CallStoreState>((set, get) => ({
  ...INITIAL_CALL_STATE,

  startCall: async ({ conversationId, mediaType, peer }) => {
    if (get().status !== 'idle') {
      Alert.alert('Đang trong cuộc gọi', 'Bạn đang ở trong một cuộc gọi khác.');
      return;
    }

    const socket = getSocket();
    if (!socket?.connected) {
      Alert.alert(
        'Mất kết nối',
        'Không thể thực hiện cuộc gọi khi chưa kết nối máy chủ.',
      );
      return;
    }

    const granted = await requestCallPermissions(mediaType);
    if (!granted) {
      Alert.alert(
        'Thiếu quyền truy cập',
        mediaType === 'video'
          ? 'Vui lòng cấp quyền Micro và Camera để thực hiện cuộc gọi video.'
          : 'Vui lòng cấp quyền Micro để thực hiện cuộc gọi thoại.',
      );
      return;
    }

    try {
      const localStream = await webrtcService.startLocalMedia(mediaType);
      startAudioSession(mediaType);
      set({
        status: 'calling',
        conversationId,
        mediaType,
        direction: 'outgoing',
        peer,
        localStream,
        remoteStream: null,
        micEnabled: true,
        camEnabled: mediaType === 'video',
        speakerOn: mediaType === 'video',
        peerMicEnabled: true,
        peerCamEnabled: mediaType === 'video',
        connectedAt: null,
        statusMessage: 'Đang gọi...',
        iceState: 'new',
      });

      socket.emit(
        'call:initiate',
        { conversationId, mediaType },
        (ack: any) => {
          if (!ack?.ok) {
            webrtcService.cleanup();
            set({ ...INITIAL_CALL_STATE });
            Alert.alert(
              'Không thể gọi',
              ack?.message || 'Người nhận hiện không thể bắt máy.',
            );
            return;
          }

          set({
            callId: String(ack.callId),
            iceServers: ack.iceServers || [],
            statusMessage: 'Đang đổ chuông...',
          });
        },
      );
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi startCall:', err);
      }
      webrtcService.cleanup();
      set({ ...INITIAL_CALL_STATE });
      Alert.alert('Lỗi thiết bị', 'Không thể khởi động Micro/Camera.');
    }
  },

  receiveIncomingCall: (payload) => {
    if (!payload?.callId) return;
    if (get().status !== 'idle') {
      return;
    }

    const caller = payload.caller || {};
    set({
      status: 'ringing',
      callId: String(payload.callId),
      conversationId: String(payload.conversationId || ''),
      mediaType: payload.mediaType === 'video' ? 'video' : 'audio',
      direction: 'incoming',
      peer: {
        id: String(caller._id || ''),
        name: caller.displayName || caller.username || 'Người dùng MyChat',
        avatarUrl: resolveMediaUrl(caller.avatarUrl),
      },
      iceServers: payload.iceServers || [],
      localStream: null,
      remoteStream: null,
      micEnabled: true,
      camEnabled: payload.mediaType === 'video',
      peerMicEnabled: true,
      peerCamEnabled: payload.mediaType === 'video',
      connectedAt: null,
      statusMessage:
        payload.mediaType === 'video'
          ? 'Cuộc gọi video đến...'
          : 'Cuộc gọi thoại đến...',
      iceState: 'new',
    });
  },

  acceptCall: async () => {
    const { callId, mediaType, iceServers } = get();
    const socket = getSocket();
    if (!callId || !socket?.connected) {
      get().resetCall();
      return;
    }

    const granted = await requestCallPermissions(mediaType);
    if (!granted) {
      Alert.alert(
        'Thiếu quyền truy cập',
        'Vui lòng cấp quyền Micro/Camera để nhận cuộc gọi.',
      );
      get().rejectCall();
      return;
    }

    try {
      startAudioSession(mediaType);
      set({
        status: 'connecting',
        statusMessage: 'Đang kết nối...',
        speakerOn: mediaType === 'video',
      });

      await webrtcService.initPeerConnection(iceServers, mediaType, {
        onLocalStream: (stream) => set({ localStream: stream }),
        onRemoteStream: (stream) =>
          set((s) => ({
            remoteStream: stream,
            status: 'connected',
            connectedAt: s.connectedAt ?? Date.now(),
            statusMessage: '',
            mediaType:
              stream.getVideoTracks().length > 0 ? 'video' : s.mediaType,
          })),
        onIceCandidate: (candidate) => {
          const cid = get().callId;
          if (cid) {
            getSocket()?.emit('call:ice-candidate', { callId: cid, candidate });
          }
        },
        onConnectionStateChange: (connState) => {
          set({ iceState: connState });
          if (connState === 'connected' || connState === 'completed') {
            set((s) => ({
              status: 'connected',
              connectedAt: s.connectedAt ?? Date.now(),
              statusMessage: '',
            }));
          } else if (connState === 'disconnected' || connState === 'failed') {
            const { callId: cid, direction } = get();
            set({ statusMessage: 'Đang khôi phục kết nối cuộc gọi...' });
            // Phía gọi chủ động lấy TURN mới và restartIce để tránh SDP glare (tối đa 1 lần / 5s)
            if (
              cid &&
              direction === 'outgoing' &&
              Date.now() - lastIceRestartAt > 5000
            ) {
              lastIceRestartAt = Date.now();
              triggerIceRestartWithFreshTurn(cid);
            }
          }
        },
      });

      socket.emit('call:accept', { callId }, (ack: any) => {
        if (!ack?.ok) {
          get().resetCall();
          Alert.alert(
            'Cuộc gọi đã kết thúc',
            ack?.message || 'Cuộc gọi không còn hiệu lực.',
          );
        }
      });
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi acceptCall:', err);
      }
      get().rejectCall();
    }
  },

  rejectCall: () => {
    const { callId } = get();
    if (callId) {
      getSocket()?.emit('call:reject', { callId, reason: 'rejected' });
    }
    get().resetCall();
  },

  endCall: () => {
    const { callId, status, direction } = get();
    const socket = getSocket();
    if (callId && socket?.connected) {
      if (status === 'calling' && direction === 'outgoing') {
        socket.emit('call:cancel', { callId });
      } else if (status === 'ringing' && direction === 'incoming') {
        socket.emit('call:reject', { callId, reason: 'rejected' });
      } else {
        socket.emit('call:end', { callId });
      }
    }
    get().resetCall();
  },

  toggleMic: () => {
    const next = !get().micEnabled;
    webrtcService.setMicEnabled(next);
    set({ micEnabled: next });
    const { callId, camEnabled } = get();
    if (callId) {
      getSocket()?.emit('call:media_state', {
        callId,
        micEnabled: next,
        camEnabled,
      });
    }
  },

  toggleCam: async () => {
    const { camEnabled, callId, micEnabled } = get();
    const next = !camEnabled;

    if (!next) {
      webrtcService.setCamEnabled(false);
      set({ camEnabled: false });
      if (callId) {
        getSocket()?.emit('call:media_state', {
          callId,
          micEnabled,
          camEnabled: false,
        });
      }
      return;
    }

    // Bật camera (kể cả khi đang gọi thoại -> nâng cấp lên video)
    const granted = await requestCallPermissions('video');
    if (!granted) {
      Alert.alert(
        'Thiếu quyền Camera',
        'Vui lòng cấp quyền Camera để bật hình ảnh trong cuộc gọi.',
      );
      return;
    }

    try {
      const { stream, offer } = await webrtcService.enableVideoTrack();
      set({
        localStream: stream,
        camEnabled: true,
        mediaType: 'video',
      });

      if (callId) {
        const socket = getSocket();
        socket?.emit('call:media_state', {
          callId,
          micEnabled,
          camEnabled: true,
        });
        if (offer) {
          socket?.emit('call:renegotiate', { callId, mediaType: 'video' });
          socket?.emit('call:offer', { callId, sdp: offer });
        }
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi bật camera:', err);
      }
      Alert.alert('Không thể bật Camera', 'Thiết bị không hỗ trợ hoặc camera đang bận.');
    }
  },

  toggleSpeaker: () => {
    const next = !get().speakerOn;
    set({ speakerOn: next });
    const icm = loadInCallManager();
    if (icm?.setForceSpeakerphoneOn) {
      try {
        icm.setForceSpeakerphoneOn(next);
      } catch {
        // ignore
      }
    }
  },

  switchCamera: () => {
    webrtcService.switchCamera();
  },

  handleCallAccepted: async ({ callId }) => {
    const state = get();
    if (state.callId !== String(callId)) return;

    try {
      set({ status: 'connecting', statusMessage: 'Đang thiết lập kết nối...' });

      await webrtcService.initPeerConnection(state.iceServers, state.mediaType, {
        onLocalStream: (stream) => set({ localStream: stream }),
        onRemoteStream: (stream) =>
          set((s) => ({
            remoteStream: stream,
            status: 'connected',
            connectedAt: s.connectedAt ?? Date.now(),
            statusMessage: '',
            mediaType:
              stream.getVideoTracks().length > 0 ? 'video' : s.mediaType,
          })),
        onIceCandidate: (candidate) => {
          const cid = get().callId;
          if (cid) {
            getSocket()?.emit('call:ice-candidate', { callId: cid, candidate });
          }
        },
        onConnectionStateChange: (connState) => {
          set({ iceState: connState });
          if (connState === 'connected' || connState === 'completed') {
            set((s) => ({
              status: 'connected',
              connectedAt: s.connectedAt ?? Date.now(),
              statusMessage: '',
            }));
          } else if (connState === 'disconnected' || connState === 'failed') {
            const { callId: cid, direction } = get();
            set({ statusMessage: 'Đang khôi phục kết nối cuộc gọi...' });
            // Phía gọi chủ động lấy TURN mới và restartIce để tránh SDP glare (tối đa 1 lần / 5s)
            if (
              cid &&
              direction === 'outgoing' &&
              Date.now() - lastIceRestartAt > 5000
            ) {
              lastIceRestartAt = Date.now();
              triggerIceRestartWithFreshTurn(cid);
            }
          }
        },
      });

      const offer = await webrtcService.createOffer();
      getSocket()?.emit('call:offer', { callId, sdp: offer });
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi tạo offer:', err);
      }
      get().endCall();
    }
  },

  handleCallOffer: async ({ callId, sdp }) => {
    if (get().callId !== String(callId)) return;
    try {
      const answer = await webrtcService.handleOffer(sdp);
      getSocket()?.emit('call:answer', { callId, sdp: answer });
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi xử lý offer:', err);
      }
      get().endCall();
    }
  },

  handleCallAnswer: async ({ callId, sdp }) => {
    if (get().callId !== String(callId)) return;
    try {
      await webrtcService.handleAnswer(sdp);
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi xử lý answer:', err);
      }
    }
  },

  handleIceCandidate: async ({ callId, candidate }) => {
    if (get().callId !== String(callId)) return;
    await webrtcService.addIceCandidate(candidate);
  },

  handlePeerMediaState: ({ callId, micEnabled, camEnabled }) => {
    if (get().callId !== String(callId)) return;
    set((s) => ({
      peerMicEnabled: Boolean(micEnabled),
      peerCamEnabled: Boolean(camEnabled),
      mediaType: camEnabled ? 'video' : s.mediaType,
    }));
  },

  handlePeerDisconnected: (payload) => {
    const currentId = get().callId;
    if (payload?.callId && currentId && String(payload.callId) !== currentId) {
      return;
    }
    if (get().status !== 'idle') {
      set({
        statusMessage: 'Đối phương đang mất kết nối, chờ kết nối lại...',
      });
    }
  },

  handlePeerReconnected: (payload) => {
    const currentId = get().callId;
    if (payload?.callId && currentId && String(payload.callId) !== currentId) {
      return;
    }
    if (get().status === 'connected') {
      set({ statusMessage: '' });
    }
  },

  checkPendingCall: async () => {
    if (get().status !== 'idle') return;
    try {
      const { data } = await callsApi.getPendingCall();
      const pending = data?.call ?? data?.pendingCall;
      if (pending?.callId || pending?._id) {
        get().receiveIncomingCall({
          ...pending,
          callId: String(pending.callId || pending._id),
        });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('[call] Lỗi checkPendingCall:', err);
      }
    }
  },

  resumeCallIfActive: () => {
    const { status, callId } = get();
    const socket = getSocket();
    if (status === 'idle' || !callId || !socket?.connected) {
      return;
    }
    socket.emit('call:resume', { callId }, (ack: any) => {
      if (ack && ack.ok === false) {
        get().resetCall();
      }
    });
  },

  handleCallEnded: (payload) => {
    const currentId = get().callId;
    if (payload?.callId && currentId && String(payload.callId) !== currentId) {
      return;
    }
    get().resetCall();
  },

  resetCall: () => {
    stopAudioSession();
    webrtcService.cleanup();
    set({ ...INITIAL_CALL_STATE });
  },
}));
