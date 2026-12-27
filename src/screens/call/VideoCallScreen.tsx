import React, { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CallControls from '../../components/call/CallControls';
import VideoView from '../../components/call/VideoView';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import { useCallStore } from '../../store/useCallStore';
import { formatVoiceDuration } from '../../utils/formatDate';

export default function VideoCallScreen() {
  const insets = useSafeAreaInsets();
  const {
    status,
    peer,
    localStream,
    remoteStream,
    micEnabled,
    camEnabled,
    speakerOn,
    peerMicEnabled,
    peerCamEnabled,
    connectedAt,
    statusMessage,
    iceState,
    toggleMic,
    toggleCam,
    toggleSpeaker,
    switchCamera,
    endCall,
  } = useCallStore();

  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (status !== 'connected' || !connectedAt) {
      setElapsedSec(0);
      return;
    }
    const tick = () => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - connectedAt) / 1000)),
      );
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [status, connectedAt]);

  const subtitle =
    status === 'connected'
      ? formatVoiceDuration(elapsedSec)
      : statusMessage || 'Đang kết nối...';

  const hasRemoteVideo = Boolean(
    remoteStream && remoteStream.getVideoTracks().length > 0 && peerCamEnabled,
  );
  const hasLocalVideo = Boolean(
    localStream && localStream.getVideoTracks().length > 0 && camEnabled,
  );
  const isDarkVideoBg = hasRemoteVideo || hasLocalVideo;

  return (
    <View style={[styles.root, !isDarkVideoBg && styles.audioRoot]}>
      <StatusBar
        barStyle="light-content"
        backgroundColor={isDarkVideoBg ? '#0F172A' : Theme.colors.primaryDark}
      />

      {/* Remote Video Fullscreen or Audio/Avatar View */}
      {hasRemoteVideo ? (
        <VideoView
          stream={remoteStream}
          objectFit="cover"
          zOrder={0}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={styles.centerInfo}>
          <View style={styles.avatarRing}>
            <Avatar
              name={peer?.name || 'Người dùng MyChat'}
              uri={peer?.avatarUrl}
              size={112}
            />
          </View>
          <Text style={styles.peerName}>
            {peer?.name || 'Người dùng MyChat'}
          </Text>
          <Text style={styles.statusText}>{subtitle}</Text>
          {!peerMicEnabled && status === 'connected' && (
            <View style={styles.mutedBadge}>
              <Text style={styles.mutedBadgeText}>
                🔇 Đối phương đang tắt micro
              </Text>
            </View>
          )}
          {(iceState === 'failed' || iceState === 'disconnected') && (
            <View style={styles.warnBadge}>
              <Text style={styles.warnBadgeText}>
                ⚠️ Mạng không thông trực tiếp (khác mạng/NAT) — cần cùng Wi-Fi hoặc bật TURN server
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Top Overlay Header during video */}
      {hasRemoteVideo && (
        <View
          style={[
            styles.topOverlay,
            { paddingTop: Math.max(insets.top, 14) + 6 },
          ]}
        >
          <Text style={styles.topName}>{peer?.name || 'Cuộc gọi video'}</Text>
          <Text style={styles.topTimer}>{subtitle}</Text>
        </View>
      )}

      {/* Local Picture-in-Picture Camera Preview */}
      {hasLocalVideo && (
        <View
          style={[
            styles.pipWrap,
            { top: Math.max(insets.top, 16) + 58 },
          ]}
        >
          <VideoView
            stream={localStream}
            mirror
            zOrder={1}
            objectFit="cover"
            style={styles.pipVideo}
          />
        </View>
      )}

      {/* Bottom Controls */}
      <View
        style={[
          styles.bottomWrap,
          { paddingBottom: Math.max(insets.bottom, 18) + 12 },
        ]}
      >
        <CallControls
          micEnabled={micEnabled}
          camEnabled={camEnabled}
          speakerOn={speakerOn}
          onToggleMic={toggleMic}
          onToggleCam={toggleCam}
          onToggleSpeaker={toggleSpeaker}
          onSwitchCamera={switchCamera}
          onEndCall={endCall}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  audioRoot: {
    backgroundColor: Theme.colors.primaryDark,
  },
  centerInfo: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 90,
  },
  avatarRing: {
    padding: 8,
    borderRadius: 72,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    marginBottom: 18,
  },
  peerName: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
  },
  statusText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 15.5,
    fontWeight: '600',
    marginTop: 8,
  },
  mutedBadge: {
    marginTop: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
  },
  mutedBadgeText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  warnBadge: {
    marginTop: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(254, 202, 202, 0.5)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  warnBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    textAlign: 'center',
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    alignItems: 'center',
  },
  topName: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  topTimer: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 13.5,
    marginTop: 2,
  },
  pipWrap: {
    position: 'absolute',
    right: 16,
    width: 112,
    height: 158,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.7)',
    backgroundColor: '#1E293B',
  },
  pipVideo: {
    width: '100%',
    height: '100%',
  },
  bottomWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
});
