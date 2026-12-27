import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import * as callsApi from '../../services/api/calls';
import { useAuthStore } from '../../store/useAuthStore';
import { useCallStore } from '../../store/useCallStore';
import { CallHistoryItem } from '../../types';
import {
  formatConversationTime,
  formatVoiceDuration,
} from '../../utils/formatDate';
import { resolveMediaUrl } from '../../utils/url';

const PAGE_LIMIT = 20;

const mapCallLog = (raw: any, myUserId?: string): CallHistoryItem => {
  const caller = raw.caller || {};
  const callee = raw.callee || raw.recipient || {};
  const callerId = String(caller._id || caller.id || raw.callerId || '');
  const isOutgoing = myUserId ? callerId === String(myUserId) : raw.direction === 'outgoing';
  const peerRaw = raw.peer || (isOutgoing ? callee : caller);

  return {
    id: String(raw._id || raw.id),
    conversationId: String(
      raw.conversation?._id || raw.conversation || raw.conversationId || '',
    ),
    mediaType: raw.mediaType === 'video' ? 'video' : 'audio',
    status: raw.status || 'ended',
    direction: isOutgoing ? 'outgoing' : 'incoming',
    durationSec: typeof raw.durationSec === 'number' ? raw.durationSec : 0,
    createdAt: raw.createdAt ? new Date(raw.createdAt).getTime() : Date.now(),
    peer: {
      id: String(peerRaw?._id || peerRaw?.id || ''),
      name:
        peerRaw?.displayName ||
        peerRaw?.username ||
        'Người dùng MyChat',
      username: peerRaw?.username,
      avatarUrl: resolveMediaUrl(peerRaw?.avatarUrl),
    },
  };
};

const formatCallSubtitle = (item: CallHistoryItem): string => {
  const dirLabel = item.direction === 'outgoing' ? 'Cuộc gọi đi' : 'Cuộc gọi đến';
  if (item.status === 'missed') {
    return item.direction === 'incoming' ? 'Cuộc gọi nhỡ' : 'Không trả lời';
  }
  if (item.status === 'rejected') return 'Đã từ chối';
  if (item.status === 'cancelled') return 'Đã hủy';
  if (item.status === 'busy') return 'Người nhận đang bận';
  if (item.durationSec > 0) {
    return `${dirLabel} • ${formatVoiceDuration(item.durationSec)}`;
  }
  return dirLabel;
};

export default function CallHistoryScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const myUserId = useAuthStore((s) => s.user?._id);

  const [items, setItems] = useState<CallHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);

  const fetchHistory = useCallback(
    async (cursor?: string, append: boolean = false) => {
      try {
        const { data } = await callsApi.getCallHistory(cursor, PAGE_LIMIT);
        const rawList = Array.isArray(data?.calls)
          ? data.calls
          : Array.isArray(data?.history)
            ? data.history
            : Array.isArray(data?.items)
              ? data.items
              : Array.isArray(data)
                ? data
                : [];
        const mapped = rawList.map((r: any) => mapCallLog(r, myUserId));
        setItems((prev) => {
          if (!append) return mapped;
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...mapped.filter((m: CallHistoryItem) => !seen.has(m.id))];
        });
        const more =
          typeof data?.hasMore === 'boolean'
            ? data.hasMore
            : rawList.length >= PAGE_LIMIT;
        setHasMore(more);
        setNextCursor(
          data?.nextCursor ??
            (mapped.length > 0 ? mapped[mapped.length - 1].id : undefined),
        );
      } catch (err) {
        if (__DEV__) {
          console.warn('[CallHistory] Lỗi tải lịch sử cuộc gọi:', err);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [myUserId],
  );

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchHistory(undefined, false);
  };

  const handleLoadMore = () => {
    if (loadingMore || !hasMore || !nextCursor) return;
    setLoadingMore(true);
    fetchHistory(nextCursor, true);
  };

  const handleCallback = (item: CallHistoryItem) => {
    if (!item.conversationId) return;
    useCallStore.getState().startCall({
      conversationId: item.conversationId,
      mediaType: item.mediaType,
      peer: {
        id: item.peer.id,
        name: item.peer.name,
        avatarUrl: item.peer.avatarUrl,
      },
    });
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
        <Text style={styles.headerTitle}>Lịch sử cuộc gọi</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={Theme.colors.primary} />
          <Text style={styles.emptySub}>Đang tải lịch sử cuộc gọi...</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={
            items.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[Theme.colors.primary]}
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={Theme.colors.primary} />
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const isMissed =
              item.status === 'missed' || item.status === 'rejected';
            const arrow = item.direction === 'outgoing' ? '↗' : '↙';
            return (
              <View style={styles.row}>
                <Avatar
                  name={item.peer.name}
                  uri={item.peer.avatarUrl}
                  size={46}
                />
                <View style={styles.info}>
                  <Text
                    style={[styles.name, isMissed && styles.nameMissed]}
                    numberOfLines={1}
                  >
                    {item.peer.name}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {arrow} {formatCallSubtitle(item)} •{' '}
                    {formatConversationTime(item.createdAt)}
                  </Text>
                </View>
                {item.conversationId ? (
                  <TouchableOpacity
                    style={styles.callBtn}
                    onPress={() => handleCallback(item)}
                    accessibilityLabel="Gọi lại"
                  >
                    <Text style={styles.callIcon}>
                      {item.mediaType === 'video' ? '📹' : '📞'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyEmoji}>📞</Text>
              <Text style={styles.emptyTitle}>Chưa có cuộc gọi nào</Text>
              <Text style={styles.emptySub}>
                Lịch sử các cuộc gọi thoại và video 1-1 sẽ xuất hiện tại đây.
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
  },
  emptySub: {
    fontSize: 13.5,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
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
  nameMissed: {
    color: Theme.colors.danger,
  },
  meta: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.colors.primaryTint,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
  },
  callIcon: {
    fontSize: 17,
  },
  footerLoader: {
    paddingVertical: 14,
    alignItems: 'center',
  },
});
