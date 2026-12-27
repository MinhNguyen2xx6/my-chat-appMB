import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Theme } from '../../config/theme';

interface CallControlsProps {
  micEnabled: boolean;
  camEnabled: boolean;
  speakerOn: boolean;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleSpeaker: () => void;
  onSwitchCamera: () => void;
  onEndCall: () => void;
}

export default function CallControls({
  micEnabled,
  camEnabled,
  speakerOn,
  onToggleMic,
  onToggleCam,
  onToggleSpeaker,
  onSwitchCamera,
  onEndCall,
}: CallControlsProps) {
  return (
    <View style={styles.bar}>
      <TouchableOpacity
        style={[styles.btn, !micEnabled && styles.btnOff]}
        activeOpacity={0.8}
        onPress={onToggleMic}
      >
        <Text style={styles.icon}>{micEnabled ? '🎙️' : '🔇'}</Text>
        <Text style={styles.label}>{micEnabled ? 'Micro' : 'Đã tắt'}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.btn, !camEnabled && styles.btnOff]}
        activeOpacity={0.8}
        onPress={onToggleCam}
      >
        <Text style={styles.icon}>{camEnabled ? '📹' : '📷'}</Text>
        <Text style={styles.label}>{camEnabled ? 'Tắt cam' : 'Bật cam'}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.btn, speakerOn && styles.btnOff]}
        activeOpacity={0.8}
        onPress={onToggleSpeaker}
      >
        <Text style={styles.icon}>{speakerOn ? '🔊' : '🔈'}</Text>
        <Text style={styles.label}>{speakerOn ? 'Loa ngoài' : 'Loa trong'}</Text>
      </TouchableOpacity>

      {camEnabled && (
        <TouchableOpacity
          style={styles.btn}
          activeOpacity={0.8}
          onPress={onSwitchCamera}
        >
          <Text style={styles.icon}>🔄</Text>
          <Text style={styles.label}>Đổi cam</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[styles.btn, styles.endBtn]}
        activeOpacity={0.85}
        onPress={onEndCall}
      >
        <Text style={styles.icon}>📞</Text>
        <Text style={styles.label}>Kết thúc</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 28,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
  },
  btn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnOff: {
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  endBtn: {
    backgroundColor: Theme.colors.danger,
  },
  icon: {
    fontSize: 21,
  },
  label: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
