import { Alert } from 'react-native';
import { useCallStore } from '../src/store/useCallStore';
import { useChatStore } from '../src/store/useChatStore';
import * as callsApi from '../src/services/api/calls';
import { getSocket } from '../src/services/socket';
import { webrtcService } from '../src/services/webrtc';
import { requestCallPermissions } from '../src/utils/permissions';

jest.mock('../src/services/socket', () => ({
  getSocket: jest.fn(),
  connectSocket: jest.fn(),
  disconnectSocket: jest.fn(),
  refreshSocketAuth: jest.fn(),
  emitTyping: jest.fn(),
}));

jest.mock('../src/services/api/calls', () => ({
  getIceServers: jest.fn(),
  getPendingCall: jest.fn(),
  getCallHistory: jest.fn(),
}));

jest.mock('../src/services/webrtc', () => ({
  webrtcService: {
    startLocalMedia: jest.fn(),
    initPeerConnection: jest.fn(),
    hasPeerConnection: jest.fn(),
    createOffer: jest.fn(),
    handleOffer: jest.fn(),
    handleAnswer: jest.fn(),
    addIceCandidate: jest.fn(),
    restartIce: jest.fn(),
    setMicEnabled: jest.fn(),
    setCamEnabled: jest.fn(),
    enableVideoTrack: jest.fn(),
    switchCamera: jest.fn(),
    cleanup: jest.fn(),
  },
}));

jest.mock('../src/utils/permissions', () => ({
  requestCallPermissions: jest.fn(),
}));

jest.mock('../src/services/callKeep', () => ({
  endAllCallKeepCalls: jest.fn(),
}));

const mockedGetSocket = getSocket as jest.Mock;
const mockedCallsApi = callsApi as jest.Mocked<typeof callsApi>;
const mockedWebrtc = webrtcService as jest.Mocked<typeof webrtcService>;
const mockedRequestPerms = requestCallPermissions as jest.Mock;

describe('useCallStore signaling & resilience', () => {
  let mockSocket: { connected: boolean; emit: jest.Mock };
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockSocket = {
      connected: true,
      emit: jest.fn(),
    };
    mockedGetSocket.mockReturnValue(mockSocket);
    mockedRequestPerms.mockResolvedValue(true);
    mockedWebrtc.startLocalMedia.mockResolvedValue({ id: 'local-stream' } as any);
    mockedWebrtc.initPeerConnection.mockResolvedValue(undefined as any);
    mockedWebrtc.hasPeerConnection.mockReturnValue(false);
    mockedWebrtc.handleOffer.mockResolvedValue({ type: 'answer', sdp: 'v=0-ans' } as any);
    mockedCallsApi.getIceServers.mockResolvedValue({
      data: {
        iceServers: [{ urls: 'turns:turn.minhng.id.vn:443?transport=tcp' }],
      },
    } as any);
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useCallStore.getState().resetCall();
  });

  afterEach(() => {
    useCallStore.getState().resetCall();
    alertSpy.mockRestore();
    jest.useRealTimers();
  });

  test('startCall resets call and alerts after 15s timeout when call:initiate receives no ack', async () => {
    await useCallStore.getState().startCall({
      conversationId: 'conv_1',
      mediaType: 'audio',
      peer: { id: 'user_2', name: 'Bob' },
    });

    expect(useCallStore.getState().status).toBe('calling');
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'call:initiate',
      { conversationId: 'conv_1', mediaType: 'audio' },
      expect.any(Function),
    );

    const ackCallback = mockSocket.emit.mock.calls[0][2];

    jest.advanceTimersByTime(15000);

    expect(useCallStore.getState().status).toBe('idle');
    expect(alertSpy).toHaveBeenCalledWith(
      'Không thể kết nối cuộc gọi',
      expect.any(String),
    );

    // Nếu ack đến trễ sau khi đã timeout -> gửi call:cancel để dọn trạng thái server
    ackCallback({ ok: true, callId: 'late_call_1' });
    expect(mockSocket.emit).toHaveBeenCalledWith('call:cancel', {
      callId: 'late_call_1',
    });
  });

  test('startCall emits call:cancel if user hangs up before call:initiate ack arrives', async () => {
    await useCallStore.getState().startCall({
      conversationId: 'conv_2',
      mediaType: 'video',
      peer: { id: 'user_3', name: 'Charlie' },
    });

    const ackCallback = mockSocket.emit.mock.calls[0][2];

    // Người dùng tắt máy ngay khi chưa có ack (callId còn null)
    useCallStore.getState().endCall();
    expect(useCallStore.getState().status).toBe('idle');

    // Ack trả về sau -> phải phát call:cancel với callId vừa tạo
    ackCallback({ ok: true, callId: 'call_cancelled_early' });
    expect(mockSocket.emit).toHaveBeenCalledWith('call:cancel', {
      callId: 'call_cancelled_early',
    });
  });

  test('handleCallOffer initializes PeerConnection and fetches ICE servers when offer arrives early', async () => {
    useCallStore.setState({
      status: 'connecting',
      callId: 'call_early_offer',
      conversationId: 'conv_3',
      mediaType: 'video',
      direction: 'incoming',
      iceServers: [],
    });
    mockedWebrtc.hasPeerConnection.mockReturnValue(false);

    await useCallStore.getState().handleCallOffer({
      callId: 'call_early_offer',
      sdp: { type: 'offer', sdp: 'v=0-offer' },
    });

    expect(mockedCallsApi.getIceServers).toHaveBeenCalledTimes(1);
    expect(mockedWebrtc.initPeerConnection).toHaveBeenCalledWith(
      [{ urls: 'turns:turn.minhng.id.vn:443?transport=tcp' }],
      'video',
      expect.objectContaining({
        onLocalStream: expect.any(Function),
        onRemoteStream: expect.any(Function),
        onIceCandidate: expect.any(Function),
      }),
    );
    expect(mockedWebrtc.handleOffer).toHaveBeenCalledWith({
      type: 'offer',
      sdp: 'v=0-offer',
    });
    expect(mockSocket.emit).toHaveBeenCalledWith('call:answer', {
      callId: 'call_early_offer',
      sdp: { type: 'answer', sdp: 'v=0-ans' },
    });
  });

  test('acceptCall fetches /calls/ice-servers when incoming call payload has no ICE servers', async () => {
    useCallStore.getState().receiveIncomingCall({
      callId: 'call_no_ice',
      conversationId: 'conv_4',
      mediaType: 'audio',
      caller: { _id: 'user_4', displayName: 'Dave' },
      iceServers: [],
    });

    await useCallStore.getState().acceptCall();

    expect(mockedCallsApi.getIceServers).toHaveBeenCalledTimes(1);
    expect(mockedWebrtc.initPeerConnection).toHaveBeenCalledWith(
      [{ urls: 'turns:turn.minhng.id.vn:443?transport=tcp' }],
      'audio',
      expect.any(Object),
    );
    expect(mockSocket.emit).toHaveBeenCalledWith(
      'call:accept',
      { callId: 'call_no_ice' },
      expect.any(Function),
    );
  });

  test('handleCallEnded resets call state and syncs conversation messages after 800ms', () => {
    const syncSpy = jest.fn();
    const fetchConvsSpy = jest.fn();
    useChatStore.setState({
      syncMessagesDelta: syncSpy as any,
      fetchConversations: fetchConvsSpy as any,
    });

    useCallStore.setState({
      status: 'connected',
      callId: 'call_end_sync',
      conversationId: 'conv_5',
      mediaType: 'audio',
      direction: 'outgoing',
    });

    useCallStore.getState().handleCallEnded({
      callId: 'call_end_sync',
      reason: 'ended',
    });

    expect(useCallStore.getState().status).toBe('idle');
    expect(useCallStore.getState().callId).toBeNull();
    expect(syncSpy).not.toHaveBeenCalled();

    jest.advanceTimersByTime(800);

    expect(syncSpy).toHaveBeenCalledWith('conv_5');
    expect(fetchConvsSpy).toHaveBeenCalledTimes(1);
  });
});
