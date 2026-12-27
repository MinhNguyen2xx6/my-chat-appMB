import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { MediaStream, RTCView } from 'react-native-webrtc';

interface VideoViewProps {
  stream: MediaStream | null;
  mirror?: boolean;
  zOrder?: number;
  objectFit?: 'contain' | 'cover';
  style?: StyleProp<ViewStyle>;
}

export default function VideoView({
  stream,
  mirror = false,
  zOrder = 0,
  objectFit = 'cover',
  style,
}: VideoViewProps) {
  const streamURL = stream ? stream.toURL() : null;
  if (!streamURL) {
    return <View style={[styles.placeholder, style]} />;
  }

  return (
    <RTCView
      streamURL={streamURL}
      mirror={mirror}
      zOrder={zOrder}
      objectFit={objectFit}
      style={[styles.rtc, style]}
    />
  );
}

const styles = StyleSheet.create({
  rtc: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  placeholder: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
});
