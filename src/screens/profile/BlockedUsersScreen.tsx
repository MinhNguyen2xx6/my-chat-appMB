import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import * as usersApi from '../../services/api/users';
import { useChatStore } from '../../store/useChatStore';
import { BlockedUser } from '../../types';
import { resolveMediaUrl } from '../../utils/url';

export default function BlockedUsersScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const unblockUser = useChatStore((s) => s.unblockUser);

  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadBlocked = useCallback(async () => {
    try {
      const { data } = await usersApi.getBlockedUsers();
      const raw = Array.isArray(data?.blockedUsers)
        ? data.blockedUsers
        : Array.isArray(data?.blocked)
          ? data.blocked
          : Array.isArray(data?.users)
            ? data.users
            : Array.isArray(data)
              ? data
              : [];
      setBlockedUsers(raw);
    } catch (err: any) {
      if (__DEV__) {
        console.warn('[BlockedUsers] Lỗi tải danh sách chặn:', err);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadBlocked();
  }, [loadBlocked]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadBlocked();
  };

  const handleUnblock = (item: BlockedUser) => {
    const uid = String(item._id || item.id || '');
    if (!uid || busyUserId) return;
    const name = item.displayName || item.username || 'người dùng này';

    Alert.alert(
      'Bỏ chặn người dùng',
      `Bạn có chắc muốn bỏ chặn "${name}"? Họ sẽ có thể gửi lời mời kết bạn lại với bạn.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Bỏ chặn',
          onPress: async () => {
            try {
              setBusyUserId(uid);
              await unblockUser(uid);
              setBlockedUsers((prev) =>
                prev.filter((u) => String(u._id || u.id) !== uid),
              );
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message ||
                  'Không thể bỏ chặn người dùng. Vui lòng thử lại.',
              );
            } finally {
              setBusyUserId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      {/* Header */}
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
        <Text style={styles.headerTitle}>Danh sách chặn</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={Theme.colors.primary} />
          <Text style={styles.emptySub}>Đang tải danh sách chặn...</Text>
        </View>
      ) : (
        <FlatList
          data={blockedUsers}
          keyExtractor={(item, idx) => String(item._id || item.id || idx)}
          contentContainerStyle={
            blockedUsers.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[Theme.colors.primary]}
            />
          }
          renderItem={({ item }) => {
            const uid = String(item._id || item.id || '');
            const displayName =
              item.displayName || item.username || 'Người dùng MyChat';
            const isBusy = busyUserId === uid;
            return (
              <View style={styles.row}>
                <Avatar
                  name={displayName}
                  uri={resolveMediaUrl(item.avatarUrl)}
                  size={46}
                />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {displayName}
                  </Text>
                  {item.username ? (
                    <Text style={styles.username} numberOfLines={1}>
                      @{item.username}
                    </Text>
                  ) : null}
                </View>
                <TouchableOpacity
                  style={styles.unblockBtn}
                  onPress={() => handleUnblock(item)}
                  disabled={isBusy}
                >
                  {isBusy ? (
                    <ActivityIndicator
                      size="small"
                      color={Theme.colors.primaryDark}
                    />
                  ) : (
                    <Text style={styles.unblockText}>Bỏ chặn</Text>
                  )}
                </TouchableOpacity>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyEmoji}>🛡️</Text>
              <Text style={styles.emptyTitle}>Chưa có người dùng nào bị chặn</Text>
              <Text style={styles.emptySub}>
                Những người bạn chặn sẽ không thể nhắn tin, gọi điện hoặc gửi lời
                mời kết bạn cho bạn.
              </Text>
            </View>
          }
        />
      )}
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
  listContent: {
    padding: 14,
    gap: 10,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyEmoji: {
    fontSize: 44,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13.5,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    gap: 12,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  username: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  unblockBtn: {
    backgroundColor: Theme.colors.primaryTint,
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radius.pill,
  },
  unblockText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
});
