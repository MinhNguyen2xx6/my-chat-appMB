import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import DocumentPicker from 'react-native-document-picker';
import ChatInput, { StickerChoice } from '../../components/chat/ChatInput';
import MessageBubble from '../../components/chat/MessageBubble';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import { CURRENT_USER_ID, useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useCallStore } from '../../store/useCallStore';
import { emitTyping } from '../../services/socket';
import { MainStackParamList, Message, TypingUser } from '../../types';
import {
  formatClockTime,
  formatDateSeparator,
  isSameCalendarDay,
} from '../../utils/formatDate';

type ChatRouteProp = RouteProp<MainStackParamList, 'ChatDetail'>;
type NavProp = NativeStackNavigationProp<MainStackParamList>;

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_TYPING: TypingUser[] = [];
const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '😡'];
const EDIT_WINDOW_MS = 15 * 60 * 1000;

export default function ChatDetailScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavProp>();
  const route = useRoute<ChatRouteProp>();
  const { conversationId } = route.params;

  const conversation = useChatStore((s) =>
    s.conversations.find((c) => c.id === conversationId),
  );
  const rawMessages = useChatStore(
    (s) => s.messagesByConversation[conversationId],
  );
  const messages = rawMessages || EMPTY_MESSAGES;
  const hasMore = useChatStore(
    (s) => s.hasMoreMessages[conversationId] ?? false,
  );
  const loadingMessages = useChatStore(
    (s) => s.loadingMessages[conversationId] ?? false,
  );
  const loadingMore = useChatStore(
    (s) => s.loadingMoreMessages[conversationId] ?? false,
  );
  const markAsRead = useChatStore((s) => s.markAsRead);
  const setActiveConversationId = useChatStore(
    (s) => s.setActiveConversationId,
  );
  const sendMessage = useChatStore((s) => s.sendMessage);
  const retryMessage = useChatStore((s) => s.retryMessage);
  const editMessage = useChatStore((s) => s.editMessage);
  const recallMessage = useChatStore((s) => s.recallMessage);
  const toggleMessageReaction = useChatStore((s) => s.toggleMessageReaction);
  const searchMessages = useChatStore((s) => s.searchMessages);
  const typingUsers = useChatStore(
    (s) => s.typingByConversation[conversationId] ?? EMPTY_TYPING,
  );
  const fetchMessages = useChatStore((s) => s.fetchMessages);
  const loadMoreMessages = useChatStore((s) => s.loadMoreMessages);
  const fetchConversationById = useChatStore((s) => s.fetchConversationById);
  const myUserId = useAuthStore((s) => s.user?._id);
  const isSessionReady = useAuthStore((s) => s.isSessionReady);

  const listRef = useRef<FlashList<Message>>(null);
  const isNearBottomRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);
  const prevLastMsgIdRef = useRef<string | null>(null);

  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [loadingConv, setLoadingConv] = useState(!conversation);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [searching, setSearching] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');

  useEffect(() => {
    hasInitialScrolledRef.current = false;
    prevLastMsgIdRef.current = null;
    isNearBottomRef.current = true;

    setActiveConversationId(conversationId);
    markAsRead(conversationId);

    return () => {
      emitTyping(conversationId, false);
      setActiveConversationId(null);
    };
  }, [conversationId, setActiveConversationId, markAsRead]);

  // Tìm kiếm tin nhắn trong hội thoại (debounced)
  useEffect(() => {
    if (!searchOpen) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const results = await searchMessages(conversationId, q);
        if (!cancelled) {
          setSearchResults(results);
        }
      } catch {
        if (!cancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, conversationId, searchMessages]);

  // Hiển thị tin nhắn từ cache ngay lập tức; chỉ gọi API đồng bộ nền khi phiên đã sẵn sàng
  useEffect(() => {
    const exists = useChatStore
      .getState()
      .conversations.some((c) => c.id === conversationId);

    if (!isSessionReady) {
      setLoadingConv(!exists);
      return;
    }

    fetchMessages(conversationId);

    if (!exists) {
      setLoadingConv(true);
      fetchConversationById(conversationId).finally(() =>
        setLoadingConv(false),
      );
    } else {
      setLoadingConv(false);
    }
  }, [conversationId, isSessionReady, fetchMessages, fetchConversationById]);

  // Chỉ tự cuộn xuống đáy khi mới mở hội thoại hoặc khi có tin mới ở cuối lúc người dùng đang ở gần đáy
  useEffect(() => {
    if (messages.length === 0) {
      return;
    }
    const lastId = messages[messages.length - 1]?.id ?? null;
    if (!hasInitialScrolledRef.current) {
      hasInitialScrolledRef.current = true;
      prevLastMsgIdRef.current = lastId;
      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: false });
      }, 60);
      return;
    }

    if (lastId !== prevLastMsgIdRef.current) {
      prevLastMsgIdRef.current = lastId;
      if (isNearBottomRef.current) {
        setTimeout(() => {
          listRef.current?.scrollToEnd({ animated: true });
        }, 60);
      }
    }
  }, [messages]);

  const lastOwnMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (
        (myUserId && messages[i].senderId === String(myUserId)) ||
        messages[i].senderId === CURRENT_USER_ID
      ) {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, myUserId]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);
    isNearBottomRef.current = distanceFromBottom < 120;
  };

  const scrollToEndSoon = () => {
    isNearBottomRef.current = true;
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
  };

  const handleSendSticker = (sticker: StickerChoice) => {
    sendMessage({
      conversationId,
      type: 'sticker',
      content: sticker.label || sticker.emoji || '[Sticker]',
      stickerId: sticker.id,
      stickerPackId: sticker.packId,
      stickerUrl: sticker.url,
      stickerEmoji: sticker.emoji,
      stickerLabel: sticker.label,
    });
    scrollToEndSoon();
  };

  const handleSendVoice = (durationSec: number, audioUri?: string) => {
    if (audioUri) {
      sendMessage({
        conversationId,
        type: 'voice',
        content: '[Tin nhắn thoại]',
        fileUrl: audioUri,
        mimeType: 'audio/mp4',
        fileName: `voice_${Date.now()}.m4a`,
        voiceDurationSec: durationSec,
      });
      scrollToEndSoon();
      return;
    }
    Alert.alert(
      'Chưa có module thu âm native',
      'Cần cài thêm react-native-audio-recorder-player để thu âm trực tiếp, hoặc bạn có thể chọn tệp âm thanh có sẵn từ thiết bị.',
      [
        { text: 'Đóng', style: 'cancel' },
        { text: 'Chọn tệp âm thanh', onPress: handlePickAndSendFile },
      ],
    );
  };

  const handleConfirmSendLocation = () => {
    const name = locationName.trim() || 'Vị trí hiện tại';
    const address = locationAddress.trim() || 'TP. Hồ Chí Minh';
    setLocationModalOpen(false);
    setLocationName('');
    setLocationAddress('');
    sendMessage({
      conversationId,
      type: 'location',
      content: `📍 ${name} — ${address}`,
      locationName: name,
      locationAddress: address,
    });
    scrollToEndSoon();
  };

  const handlePickAndSendImage = async () => {
    try {
      const res = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        quality: 0.8,
      });
      if (res.didCancel) {
        return;
      }
      if (res.errorCode) {
        Alert.alert(
          'Không thể chọn ảnh',
          res.errorMessage || 'Vui lòng cấp quyền truy cập thư viện ảnh.',
        );
        return;
      }
      const asset = res.assets?.[0];
      if (!asset?.uri) {
        return;
      }
      sendMessage({
        conversationId,
        type: 'image',
        content: '[Hình ảnh]',
        imageUrl: asset.uri,
        imageType: asset.type,
        imageFileName: asset.fileName,
      });
      scrollToEndSoon();
    } catch {
      Alert.alert('Lỗi', 'Không thể mở thư viện ảnh.');
    }
  };

  const handlePickAndSendFile = async () => {
    try {
      const picked = await DocumentPicker.pickSingle({
        type: [DocumentPicker.types.allFiles],
        copyTo: 'cachesDirectory',
      });
      const uri = picked.fileCopyUri || picked.uri;
      if (!uri) {
        return;
      }

      const mime = (picked.type || '').toLowerCase();
      const name = picked.name || `file_${Date.now()}`;
      const sizeBytes = picked.size ?? undefined;

      if (mime.startsWith('image/')) {
        sendMessage({
          conversationId,
          type: 'image',
          content: '[Hình ảnh]',
          imageUrl: uri,
          imageType: picked.type || 'image/jpeg',
          imageFileName: name,
        });
      } else if (mime.startsWith('video/')) {
        sendMessage({
          conversationId,
          type: 'video',
          content: `[Video] ${name}`,
          fileUrl: uri,
          mimeType: picked.type || 'video/mp4',
          fileName: name,
          fileSizeBytes: sizeBytes,
        });
      } else if (mime.startsWith('audio/')) {
        sendMessage({
          conversationId,
          type: 'voice',
          content: `[Âm thanh] ${name}`,
          fileUrl: uri,
          mimeType: picked.type || 'audio/mpeg',
          fileName: name,
          fileSizeBytes: sizeBytes,
        });
      } else {
        sendMessage({
          conversationId,
          type: 'file',
          content: `[Tệp] ${name}`,
          fileUrl: uri,
          mimeType: picked.type || 'application/octet-stream',
          fileName: name,
          fileSizeBytes: sizeBytes,
        });
      }
      scrollToEndSoon();
    } catch (err: any) {
      if (DocumentPicker.isCancel(err)) {
        return;
      }
      Alert.alert('Lỗi', 'Không thể chọn tệp từ thiết bị.');
    }
  };

  const handleStartCall = (mediaType: 'audio' | 'video') => {
    if (!conversation) return;
    if (conversation.isGroup) {
      Alert.alert(
        'Chưa hỗ trợ gọi nhóm',
        'Hiện tại MyChat chỉ hỗ trợ gọi thoại và gọi video 1-1.',
      );
      return;
    }
    const peerMember = conversation.members[0];
    useCallStore.getState().startCall({
      conversationId: conversation.id,
      mediaType,
      peer: {
        id: peerMember?.id || '',
        name: conversation.name,
        avatarUrl: conversation.avatarUrl,
      },
    });
  };

  const typingLabel = useMemo(() => {
    if (typingUsers.length === 0) return '';
    if (!conversation?.isGroup) return 'Đang nhập...';
    const first = typingUsers[0].displayName || 'Ai đó';
    if (typingUsers.length === 1) return `${first} đang nhập...`;
    return `${first} và ${typingUsers.length - 1} người khác đang nhập...`;
  }, [typingUsers, conversation?.isGroup]);

  if (!conversation) {
    if (loadingConv) {
      return (
        <View style={styles.missingBox}>
          <ActivityIndicator size="large" color={Theme.colors.primary} />
        </View>
      );
    }
    return (
      <View style={styles.missingBox}>
        <Text style={styles.missingText}>
          Cuộc trò chuyện không còn tồn tại.
        </Text>
        <TouchableOpacity
          style={styles.backFallbackBtn}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backFallbackText}>Quay lại</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const subtitle = typingLabel
    ? typingLabel
    : conversation.isGroup
      ? `${conversation.members.length} thành viên`
      : conversation.isOnline
        ? 'Đang hoạt động'
        : conversation.lastActiveText || 'Hoạt động gần đây';

  const isActionMsgOwn = Boolean(
    actionMessage &&
      ((myUserId && actionMessage.senderId === String(myUserId)) ||
        actionMessage.senderId === CURRENT_USER_ID),
  );
  const canEditActionMsg = Boolean(
    isActionMsgOwn &&
      actionMessage &&
      actionMessage.type === 'text' &&
      !actionMessage.isRecalled &&
      !actionMessage.id.startsWith('temp_') &&
      Date.now() - actionMessage.createdAt <= EDIT_WINDOW_MS,
  );
  const canRecallActionMsg = Boolean(
    isActionMsgOwn &&
      actionMessage &&
      !actionMessage.isRecalled &&
      !actionMessage.id.startsWith('temp_'),
  );

  const handleSaveEdit = async (messageId: string, newText: string) => {
    try {
      await editMessage(conversationId, messageId, newText);
      setEditingMessage(null);
    } catch (err: any) {
      Alert.alert(
        'Không thể sửa tin nhắn',
        err?.response?.data?.message ||
          'Chỉ có thể sửa tin nhắn văn bản trong vòng 15 phút.',
      );
    }
  };

  const handleConfirmRecall = (msg: Message) => {
    Alert.alert(
      'Thu hồi tin nhắn',
      'Tin nhắn này sẽ bị thu hồi với mọi người trong cuộc trò chuyện.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Thu hồi',
          style: 'destructive',
          onPress: async () => {
            try {
              await recallMessage(conversationId, msg.id);
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message || 'Không thể thu hồi tin nhắn.',
              );
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <StatusBar
        barStyle="light-content"
        backgroundColor={Theme.colors.headerBg}
      />

      {/* Chat Header */}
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

        <TouchableOpacity
          style={styles.headerCenter}
          activeOpacity={0.8}
          onPress={() =>
            navigation.navigate('ConversationInfo', { conversationId })
          }
        >
          <Avatar
            name={conversation.name}
            uri={conversation.avatarUrl}
            size={38}
            isOnline={conversation.isOnline}
            isGroup={conversation.isGroup}
            members={conversation.members}
          />
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerName} numberOfLines={1}>
              {conversation.name}
            </Text>
            <Text style={styles.headerStatus} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          {!conversation.isGroup && (
            <>
              <TouchableOpacity
                style={styles.headerActionBtn}
                onPress={() => handleStartCall('audio')}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                accessibilityLabel="Gọi thoại 1-1"
              >
                <Text style={styles.headerActionIcon}>📞</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.headerActionBtn}
                onPress={() => handleStartCall('video')}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                accessibilityLabel="Gọi video 1-1"
              >
                <Text style={styles.headerActionIcon}>📹</Text>
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            style={styles.headerActionBtn}
            onPress={() => {
              setSearchOpen((v) => !v);
              setSearchQuery('');
            }}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityLabel="Tìm kiếm tin nhắn"
          >
            <Text style={styles.headerActionIcon}>🔍</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerActionBtn}
            onPress={() =>
              navigation.navigate('ConversationInfo', { conversationId })
            }
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityLabel="Thông tin hội thoại"
          >
            <Text style={styles.headerActionIcon}>☰</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* In-conversation Search Bar */}
      {searchOpen && (
        <View style={styles.searchPanel}>
          <View style={styles.searchBarRow}>
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Tìm tin nhắn trong hội thoại..."
              placeholderTextColor={Theme.colors.textMuted}
              autoFocus
            />
            {searching ? (
              <ActivityIndicator
                size="small"
                color={Theme.colors.primaryDark}
              />
            ) : null}
            <TouchableOpacity
              onPress={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              style={styles.searchCloseBtn}
            >
              <Text style={styles.searchCloseText}>Đóng</Text>
            </TouchableOpacity>
          </View>

          {searchQuery.trim().length > 0 && !searching && (
            <View style={styles.searchResultsWrap}>
              {searchResults.length === 0 ? (
                <Text style={styles.searchEmptyText}>
                  Không tìm thấy tin nhắn nào khớp "{searchQuery.trim()}"
                </Text>
              ) : (
                searchResults.slice(0, 6).map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.searchResultRow}
                    onPress={() => {
                      const idx = messages.findIndex((m) => m.id === item.id);
                      setSearchOpen(false);
                      setSearchQuery('');
                      if (idx !== -1) {
                        listRef.current?.scrollToIndex({
                          index: idx,
                          animated: true,
                          viewPosition: 0.5,
                        });
                      }
                    }}
                  >
                    <Text style={styles.searchResultSender} numberOfLines={1}>
                      {item.senderName || 'Thành viên'} •{' '}
                      {formatClockTime(item.createdAt)}
                    </Text>
                    <Text style={styles.searchResultText} numberOfLines={1}>
                      {item.content}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}
        </View>
      )}

      {/* Body + Input (Android windowSoftInputMode="adjustResize" tự co layout) */}
      <View style={styles.flex}>
        <FlashList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          estimatedItemSize={72}
          contentContainerStyle={styles.listContent}
          onScroll={handleScroll}
          scrollEventThrottle={100}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            hasMore ? (
              <View style={styles.loadMoreWrap}>
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  onPress={() => loadMoreMessages(conversationId)}
                  disabled={loadingMore}
                >
                  {loadingMore ? (
                    <ActivityIndicator
                      size="small"
                      color={Theme.colors.primaryDark}
                    />
                  ) : (
                    <Text style={styles.loadMoreText}>
                      ↑ Tải thêm tin nhắn cũ
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            ) : null
          }
          ListEmptyComponent={
            loadingMessages ? (
              <View style={styles.emptyChat}>
                <ActivityIndicator size="small" color={Theme.colors.primary} />
                <Text style={styles.emptyChatSub}>Đang tải tin nhắn...</Text>
              </View>
            ) : (
              <View style={styles.emptyChat}>
                <Avatar
                  name={conversation.name}
                  uri={conversation.avatarUrl}
                  size={68}
                  isGroup={conversation.isGroup}
                  members={conversation.members}
                />
                <Text style={styles.emptyChatName}>{conversation.name}</Text>
                <Text style={styles.emptyChatSub}>
                  Hãy gửi lời chào để bắt đầu cuộc trò chuyện!
                </Text>
              </View>
            )
          }
          renderItem={({ item, index }) => {
            const prev = index > 0 ? messages[index - 1] : null;
            const showDateHeader =
              !prev || !isSameCalendarDay(prev.createdAt, item.createdAt);
            const showSenderInfo =
              showDateHeader || !prev || prev.senderId !== item.senderId;

            return (
              <View>
                {showDateHeader && (
                  <View style={styles.datePillWrap}>
                    <View style={styles.datePill}>
                      <Text style={styles.datePillText}>
                        {formatDateSeparator(item.createdAt)}
                      </Text>
                    </View>
                  </View>
                )}
                <MessageBubble
                  message={item}
                  isGroup={conversation.isGroup}
                  showSenderInfo={showSenderInfo}
                  isLastOwnMessage={item.id === lastOwnMessageId}
                  onPressImage={(uri) => setPreviewImage(uri)}
                  onRetry={(msg) => retryMessage(conversationId, msg.id)}
                  onLongPress={(msg) => setActionMessage(msg)}
                  onToggleReaction={(msg, emoji) =>
                    toggleMessageReaction(conversationId, msg.id, emoji)
                  }
                />
              </View>
            );
          }}
        />

        {typingLabel ? (
          <View style={styles.typingBar}>
            <Text style={styles.typingText}>{typingLabel}</Text>
          </View>
        ) : null}

        <ChatInput
          disabled={Boolean(conversation.isBlocked)}
          disabledText="Bạn không thể gửi tin nhắn cho cuộc trò chuyện này."
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
          editingMessage={editingMessage}
          onCancelEdit={() => setEditingMessage(null)}
          onSaveEdit={handleSaveEdit}
          onTypingChange={(isTyping) => emitTyping(conversationId, isTyping)}
          onSendText={(text) => {
            const replyPreview = replyingTo
              ? {
                  id: replyingTo.id,
                  senderName: replyingTo.senderName,
                  content: replyingTo.content,
                  type: replyingTo.type,
                }
              : undefined;
            sendMessage({
              conversationId,
              type: 'text',
              content: text,
              replyTo: replyPreview,
            });
            setReplyingTo(null);
            scrollToEndSoon();
          }}
          onSendSticker={handleSendSticker}
          onSendImage={handlePickAndSendImage}
          onSendFile={handlePickAndSendFile}
          onSendLocation={() => setLocationModalOpen(true)}
          onSendVoice={handleSendVoice}
        />
      </View>

      {/* Location Picker Modal */}
      <Modal
        visible={locationModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLocationModalOpen(false)}
      >
        <Pressable
          style={styles.locationOverlay}
          onPress={() => setLocationModalOpen(false)}
        >
          <Pressable style={styles.locationCard} onPress={() => {}}>
            <Text style={styles.locationModalTitle}>📍 Chia sẻ vị trí</Text>
            <TextInput
              style={styles.locationInput}
              value={locationName}
              onChangeText={setLocationName}
              placeholder="Tên địa điểm (vd: Quán cà phê, Văn phòng...)"
              placeholderTextColor={Theme.colors.textMuted}
            />
            <TextInput
              style={styles.locationInput}
              value={locationAddress}
              onChangeText={setLocationAddress}
              placeholder="Địa chỉ chi tiết (vd: Quận 1, TP. Hồ Chí Minh)"
              placeholderTextColor={Theme.colors.textMuted}
            />
            <View style={styles.locationBtnRow}>
              <TouchableOpacity
                style={styles.locationCancelBtn}
                onPress={() => setLocationModalOpen(false)}
              >
                <Text style={styles.locationCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.locationSendBtn}
                onPress={handleConfirmSendLocation}
              >
                <Text style={styles.locationSendText}>Gửi vị trí</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Message Long-Press Actions & Quick Reactions */}
      <Modal
        visible={actionMessage !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActionMessage(null)}
      >
        <Pressable
          style={styles.actionOverlay}
          onPress={() => setActionMessage(null)}
        >
          <Pressable
            style={[
              styles.actionSheet,
              { paddingBottom: Math.max(insets.bottom, 18) + 8 },
            ]}
            onPress={() => {}}
          >
            <View style={styles.reactionBar}>
              {QUICK_REACTIONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={styles.quickReactionBtn}
                  onPress={() => {
                    const target = actionMessage;
                    setActionMessage(null);
                    if (target && !target.id.startsWith('temp_')) {
                      toggleMessageReaction(conversationId, target.id, emoji);
                    }
                  }}
                >
                  <Text style={styles.quickReactionEmoji}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                const target = actionMessage;
                setActionMessage(null);
                if (target) {
                  setEditingMessage(null);
                  setReplyingTo(target);
                }
              }}
            >
              <Text style={styles.actionIcon}>↩️</Text>
              <Text style={styles.actionText}>Trả lời</Text>
            </TouchableOpacity>

            {canEditActionMsg && (
              <TouchableOpacity
                style={styles.actionRow}
                onPress={() => {
                  const target = actionMessage;
                  setActionMessage(null);
                  if (target) {
                    setReplyingTo(null);
                    setEditingMessage(target);
                  }
                }}
              >
                <Text style={styles.actionIcon}>✏️</Text>
                <Text style={styles.actionText}>Chỉnh sửa tin nhắn</Text>
              </TouchableOpacity>
            )}

            {canRecallActionMsg && (
              <TouchableOpacity
                style={[styles.actionRow, styles.actionDanger]}
                onPress={() => {
                  const target = actionMessage;
                  setActionMessage(null);
                  if (target) {
                    handleConfirmRecall(target);
                  }
                }}
              >
                <Text style={styles.actionIcon}>🗑️</Text>
                <Text style={[styles.actionText, styles.actionDangerText]}>
                  Thu hồi tin nhắn
                </Text>
              </TouchableOpacity>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen Image Lightbox */}
      <Modal
        visible={previewImage !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <Pressable
          style={styles.lightbox}
          onPress={() => setPreviewImage(null)}
        >
          <TouchableOpacity
            style={[
              styles.lightboxClose,
              { top: Math.max(insets.top, 16) + 12 },
            ]}
            onPress={() => setPreviewImage(null)}
          >
            <Text style={styles.lightboxCloseText}>✕ Đóng</Text>
          </TouchableOpacity>
          {previewImage && (
            <Image
              source={{ uri: previewImage }}
              style={styles.lightboxImg}
              resizeMode="contain"
            />
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.chatBackground,
  },
  flex: {
    flex: 1,
  },
  header: {
    backgroundColor: Theme.colors.headerBg,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 11,
    gap: 6,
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
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitleCol: {
    flex: 1,
  },
  headerName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  headerStatus: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerActionIcon: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  listContent: {
    paddingVertical: 12,
  },
  loadMoreWrap: {
    alignItems: 'center',
    marginBottom: 10,
  },
  loadMoreBtn: {
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Theme.radius.pill,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  loadMoreText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Theme.colors.primaryDark,
  },
  datePillWrap: {
    alignItems: 'center',
    marginVertical: 10,
  },
  datePill: {
    backgroundColor: 'rgba(46, 127, 217, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Theme.radius.pill,
  },
  datePillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: Theme.colors.primaryDark,
  },
  emptyChat: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 28,
  },
  emptyChatName: {
    fontSize: 17,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginTop: 12,
  },
  emptyChatSub: {
    fontSize: 13.5,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  missingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Theme.colors.background,
    gap: 12,
  },
  missingText: {
    fontSize: 15,
    color: Theme.colors.textSecondary,
  },
  backFallbackBtn: {
    backgroundColor: Theme.colors.primaryDark,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backFallbackText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lightboxClose: {
    position: 'absolute',
    right: 20,
    zIndex: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
  },
  lightboxCloseText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  lightboxImg: {
    width: '92%',
    height: '72%',
  },
  // Search panel
  searchPanel: {
    backgroundColor: Theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radius.pill,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 7,
    fontSize: 14,
    color: Theme.colors.textPrimary,
  },
  searchCloseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  searchCloseText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  searchResultsWrap: {
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.divider,
    paddingTop: 6,
    gap: 4,
  },
  searchEmptyText: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    paddingVertical: 6,
    textAlign: 'center',
  },
  searchResultRow: {
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: Theme.colors.background,
  },
  searchResultSender: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  searchResultText: {
    fontSize: 13,
    color: Theme.colors.textPrimary,
    marginTop: 1,
  },
  // Typing indicator
  typingBar: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    backgroundColor: Theme.colors.chatBackground,
  },
  typingText: {
    fontSize: 12,
    fontStyle: 'italic',
    color: Theme.colors.primaryDark,
    fontWeight: '500',
  },
  // Message action sheet
  actionOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  actionSheet: {
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 6,
  },
  reactionBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
    marginBottom: 6,
    backgroundColor: Theme.colors.background,
    borderRadius: 16,
  },
  quickReactionBtn: {
    padding: 6,
  },
  quickReactionEmoji: {
    fontSize: 26,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    gap: 12,
  },
  actionIcon: {
    fontSize: 18,
    width: 26,
    textAlign: 'center',
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  actionDanger: {
    backgroundColor: '#FFF5F5',
  },
  actionDangerText: {
    color: Theme.colors.danger,
  },
  // Location modal
  locationOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  locationCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  locationModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  locationInput: {
    backgroundColor: Theme.colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: Theme.colors.textPrimary,
  },
  locationBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  locationCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Theme.colors.background,
  },
  locationCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  locationSendBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryDark,
  },
  locationSendText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
