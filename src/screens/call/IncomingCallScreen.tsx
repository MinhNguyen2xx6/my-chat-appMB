import React from 'react';
import {
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import { useCallStore } from '../../store/useCallStore';

export default function IncomingCallScreen() {
  const insets = useSafeAreaInsets();
  const peer = useCallStore((s) => s.peer);
  const mediaType = useCallStore((s) => s.mediaType);
  const acceptCall = useCallStore((s) => s.acceptCall);
  const rejectCall = useCallStore((s) => s.rejectCall);

  const isVideo = mediaType === 'video';

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 20) + 28,
          paddingBottom: Math.max(insets.bottom, 24) + 24,
        },
      ]}
    >
      <StatusBar barStyle="light-content" backgroundColor={Theme.colors.primaryDark} />

      <View style={styles.badge}>
        <Text style={styles.badgeText}>
          {isVideo ? '📹 Cuộc gọi video đến' : '📞 Cuộc gọi thoại đến'}
        </Text>
      </View>

      <View style={styles.center}>
        <View style={styles.avatarRing}>
          <Avatar
            name={peer?.name || 'Người dùng MyChat'}
            uri={peer?.avatarUrl}
            size={112}
          />
        </View>
        <Text style={styles.name}>{peer?.name || 'Người dùng MyChat'}</Text>
        <Text style={styles.sub}>Đang gọi cho bạn trên MyChat...</Text>
      </View>

      <View style={styles.actionsRow}>
        <View style={styles.actionCol}>
          <TouchableOpacity
            style={[styles.circleBtn, styles.rejectBtn]}
            activeOpacity={0.85}
            onPress={rejectCall}
          >
            <Text style={styles.btnIcon}>✕</Text>
          </TouchableOpacity>
          <Text style={styles.actionLabel}>Từ chối</Text>
        </View>

        <View style={styles.actionCol}>
          <TouchableOpacity
            style={[styles.circleBtn, styles.acceptBtn]}
            activeOpacity={0.85}
            onPress={acceptCall}
          >
            <Text style={styles.btnIcon}>{isVideo ? '📹' : '📞'}</Text>
          </TouchableOpacity>
          <Text style={styles.actionLabel}>Trả lời</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.primaryDark,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  badge: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Theme.radius.pill,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  center: {
    alignItems: 'center',
  },
  avatarRing: {
    padding: 8,
    borderRadius: 72,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.45)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    marginBottom: 20,
  },
  name: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
  },
  sub: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 15,
    marginTop: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
  },
  actionCol: {
    alignItems: 'center',
  },
  circleBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rejectBtn: {
    backgroundColor: Theme.colors.danger,
  },
  acceptBtn: {
    backgroundColor: Theme.colors.online,
  },
  btnIcon: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 10,
  },
});
