import {
  mediaDevices,
  MediaStream,
  RTCIceCandidate,
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export interface WebRtcCallbacks {
  onLocalStream: (stream: MediaStream) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onIceCandidate: (candidate: any) => void;
  onConnectionStateChange: (state: string) => void;
}

class WebRtcService {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingCandidates: any[] = [];
  private hasRemoteDescription = false;

  hasPeerConnection(): boolean {
    return this.pc !== null;
  }

  async startLocalMedia(mediaType: 'audio' | 'video'): Promise<MediaStream> {
    if (this.localStream) {
      return this.localStream;
    }

    const stream = await mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      } as any,
      video:
        mediaType === 'video'
          ? {
              facingMode: 'user',
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 24 },
            }
          : false,
    });

    stream.getAudioTracks().forEach((t) => {
      t.enabled = true;
    });

    this.localStream = stream;
    return stream;
  }

  async initPeerConnection(
    iceServers: any[],
    mediaType: 'audio' | 'video',
    callbacks: WebRtcCallbacks,
  ): Promise<RTCPeerConnection> {
    this.closePeerConnectionOnly();

    const servers =
      Array.isArray(iceServers) && iceServers.length > 0
        ? iceServers
        : DEFAULT_ICE_SERVERS;

    const pc = new RTCPeerConnection({ iceServers: servers });
    this.pc = pc;
    this.hasRemoteDescription = false;
    this.pendingCandidates = [];

    const localStream = await this.startLocalMedia(mediaType);
    callbacks.onLocalStream(localStream);

    localStream.getTracks().forEach((track) => {
      pc.addTrack(track, localStream);
    });

    (pc as any).addEventListener('icecandidate', (event: any) => {
      if (event?.candidate) {
        callbacks.onIceCandidate(event.candidate);
      }
    });

    (pc as any).addEventListener('track', (event: any) => {
      if (event?.track) {
        event.track.enabled = true;
      }

      if (event?.streams && event.streams[0]) {
        const incoming: MediaStream = event.streams[0];
        incoming.getTracks().forEach((t) => {
          t.enabled = true;
        });
        this.remoteStream = incoming;
        // Tạo bản sao reference mới để React/RTCView nhận diện khi có thêm track video mới (renegotiation)
        callbacks.onRemoteStream(new MediaStream(incoming.getTracks()));
      } else if (event?.track) {
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream();
        }
        const exists = this.remoteStream
          .getTracks()
          .some((t) => t.id === event.track.id);
        if (!exists) {
          this.remoteStream.addTrack(event.track);
        }
        callbacks.onRemoteStream(new MediaStream(this.remoteStream.getTracks()));
      }
    });

    const handleState = () => {
      const iceState = (pc as any).iceConnectionState;
      const connState = (pc as any).connectionState;
      const effective = iceState || connState;
      if (__DEV__) {
        console.log('[webrtc] state:', { iceState, connState });
      }
      if (effective) {
        callbacks.onConnectionStateChange(effective);
      }
    };

    (pc as any).addEventListener('iceconnectionstatechange', handleState);
    (pc as any).addEventListener('connectionstatechange', handleState);

    return pc;
  }

  async createOffer(options?: { iceRestart?: boolean }): Promise<any> {
    if (!this.pc) {
      throw new Error('PeerConnection chưa được khởi tạo');
    }
    const offer = await this.pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true,
      ...(options?.iceRestart ? { iceRestart: true } : {}),
    } as any);
    await this.pc.setLocalDescription(offer);
    return offer;
  }

  async restartIce(): Promise<any | null> {
    if (!this.pc) {
      return null;
    }
    try {
      if (typeof (this.pc as any).restartIce === 'function') {
        (this.pc as any).restartIce();
      }
      return await this.createOffer({ iceRestart: true });
    } catch (err) {
      if (__DEV__) {
        console.warn('[webrtc] Lỗi restartIce:', err);
      }
      return null;
    }
  }

  async handleOffer(sdp: any): Promise<any> {
    if (!this.pc) {
      throw new Error('PeerConnection chưa được khởi tạo');
    }
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    this.hasRemoteDescription = true;
    await this.flushPendingCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    return answer;
  }

  async handleAnswer(sdp: any): Promise<void> {
    if (!this.pc) {
      return;
    }
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    this.hasRemoteDescription = true;
    await this.flushPendingCandidates();
  }

  async addIceCandidate(candidate: any): Promise<void> {
    if (!candidate) return;
    if (!this.pc || !this.hasRemoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      if (__DEV__) {
        console.warn('[webrtc] Lỗi addIceCandidate:', err);
      }
    }
  }

  private async flushPendingCandidates(): Promise<void> {
    if (!this.pc || this.pendingCandidates.length === 0) return;
    const queue = [...this.pendingCandidates];
    this.pendingCandidates = [];
    for (const c of queue) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {}
    }
  }

  /**
   * Bật camera (hỗ trợ cả nâng cấp từ cuộc gọi thoại -> cuộc gọi video giữa chừng).
   * Trả về { stream, offer } — nếu có offer nghĩa là cần gửi renegotiate tới đối phương.
   */
  async enableVideoTrack(): Promise<{ stream: MediaStream; offer: any | null }> {
    if (!this.localStream) {
      const stream = await this.startLocalMedia('video');
      return { stream, offer: null };
    }

    const existingVideoTracks = this.localStream.getVideoTracks();
    if (existingVideoTracks.length > 0) {
      existingVideoTracks.forEach((t) => {
        t.enabled = true;
      });
      return {
        stream: new MediaStream(this.localStream.getTracks()),
        offer: null,
      };
    }

    // Cuộc gọi ban đầu chỉ có audio -> xin thêm video track và renegotiate
    const videoOnlyStream = await mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 24 },
      },
    });

    const videoTrack = videoOnlyStream.getVideoTracks()[0];
    if (!videoTrack) {
      throw new Error('Không tìm thấy camera trên thiết bị');
    }

    this.localStream.addTrack(videoTrack);
    let offer: any = null;
    if (this.pc) {
      this.pc.addTrack(videoTrack, this.localStream);
      offer = await this.createOffer();
    }

    return {
      stream: new MediaStream(this.localStream.getTracks()),
      offer,
    };
  }

  setMicEnabled(enabled: boolean): void {
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
  }

  setCamEnabled(enabled: boolean): void {
    this.localStream?.getVideoTracks().forEach((t) => {
      t.enabled = enabled;
    });
  }

  switchCamera(): void {
    this.localStream?.getVideoTracks().forEach((t: any) => {
      if (typeof t._switchCamera === 'function') {
        t._switchCamera();
      }
    });
  }

  private closePeerConnectionOnly(): void {
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
    this.remoteStream = null;
    this.hasRemoteDescription = false;
    this.pendingCandidates = [];
  }

  cleanup(): void {
    this.closePeerConnectionOnly();
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      this.localStream = null;
    }
  }
}

export const webrtcService = new WebRtcService();
