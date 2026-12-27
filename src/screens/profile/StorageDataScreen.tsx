import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme } from '../../config/theme';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { MainStackParamList } from '../../types';
import { clearCachedChatData } from '../../utils/cache';
import { formatConversationTime } from '../../utils/formatDate';

type NavProp = NativeStackNavigationProp<MainStackParamList>;

export default function StorageDataScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavProp>();
  const userId = useAuthStore((s) => s.user?._id);
  const {
    conversations,
    messagesByConversation,
    friends,
    lastSyncedAt,
    syncAll,
  } = useChatStore();

  const [clearing, setClearing] = useState(false);

  const totalCachedMessages = useMemo(
    () =>
      Object.values(messagesByConversation).reduce(
        (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
        0,
      ),
    [messagesByConversation],
  );

  const handleClearCache = () => {
    Alert.alert(
      'Xóa bộ nhớ đệm cục bộ',
      'Thao tác này chỉ xóa dữ liệu cache trên máy (tin nhắn trên máy chủ không bị ảnh hưởng) và đồng bộ lại từ đầu. Tiếp tục?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa cache',
          style: 'destructive',
          onPress: async () => {
            try {
              setClearing(true);
              clearCachedChatData(userId);
              await syncAll();
              Alert.alert(
                'Hoàn tất',
                'Đã dọn dẹp bộ nhớ đệm và đồng bộ lại dữ liệu mới nhất.',
              );
            } finally {
              setClearing(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, 10) + 6 },
        ]}
      >
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Quay lại"
        >
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Dung lượng và dữ liệu</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Bộ nhớ đệm cục bộ (MMKV)</Text>
          <Text style={styles.cardSub}>
            Lưu tối đa 100 hội thoại gần nhất và 50 tin nhắn mới nhất mỗi hội
            thoại để khởi động tức thì kể cả khi ngoại tuyến.
          </Text>

          <View style={[styles.statRow, styles.rowDivider]}>
            <Text style={styles.statLabel}>Hội thoại đã lưu</Text>
            <Text style={styles.statValue}>{conversations.length}</Text>
          </View>
          <View style={[styles.statRow, styles.rowDivider]}>
            <Text style={styles.statLabel}>Tin nhắn trong cache</Text>
            <Text style={styles.statValue}>{totalCachedMessages}</Text>
          </View>
          <View style={[styles.statRow, styles.rowDivider]}>
            <Text style={styles.statLabel}>Bạn bè đã lưu</Text>
            <Text style={styles.statValue}>{friends.length}</Text>
          </View>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Đồng bộ gần nhất</Text>
            <Text style={styles.statValue}>
              {lastSyncedAt ? formatConversationTime(lastSyncedAt) : 'Chưa đồng bộ'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.dangerBtn, clearing && styles.btnDisabled]}
            onPress={handleClearCache}
            disabled={clearing}
          >
            {clearing ? (
              <ActivityIndicator size="small" color={Theme.colors.danger} />
            ) : (
              <Text style={styles.dangerBtnText}>
                Dọn dẹp bộ nhớ đệm & đồng bộ lại
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sao lưu & Khôi phục dữ liệu</Text>
          <Text style={styles.cardSub}>
            Sao lưu toàn bộ tin nhắn và media lên Google Drive hoặc xuất tệp
            .mcbackup về thiết bị.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('BackupRestore')}
          >
            <Text style={styles.primaryBtnText}>Mở Sao lưu & Khôi phục</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  header: {
    backgroundColor: Theme.colors.headerBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backArrow: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 36,
  },
  scroll: {
    padding: 14,
    gap: 14,
  },
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  cardSub: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    lineHeight: 18,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  statLabel: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
  },
  statValue: {
    fontSize: 14.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  dangerBtn: {
    marginTop: 4,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: {
    color: Theme.colors.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    backgroundColor: Theme.colors.primaryDark,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
