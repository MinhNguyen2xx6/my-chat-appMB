import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Theme } from '../../config/theme';
import { useAuthStore } from '../../store/useAuthStore';
import { CURRENT_USER_ID } from '../../store/useChatStore';
import { Message } from '../../types';
import { formatClockTime, formatVoiceDuration } from '../../utils/formatDate';
import Avatar from '../common/Avatar';

interface MessageBubbleProps {
  message: Message;
  isGroup: boolean;
  showSenderInfo: boolean;
  isLastOwnMessage: boolean;
  onPressImage?: (uri: string) => void;
  onRetry?: (message: Message) => void;
  onLongPress?: (message: Message) => void;
  onToggleReaction?: (message: Message, emoji: string) => void;
}

const WAVE_BARS = [8, 16, 12, 22, 14, 18, 10, 24, 16, 12, 20, 14, 10, 16, 12];

export default function MessageBubble({
  message,
  isGroup,
  showSenderInfo,
  isLastOwnMessage,
  onPressImage,
  onRetry,
  onLongPress,
  onToggleReaction,
}: MessageBubbleProps) {
  const myUserId = useAuthStore((s) => s.user?._id);
  const isMe =
    (Boolean(myUserId) && message.senderId === String(myUserId)) ||
    message.senderId === CURRENT_USER_ID;
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);

  const duration = message.voiceDurationSec ?? 10;

  useEffect(() => {
    if (!isPlayingVoice) {
      return;
    }
    const timer = setInterval(() => {
      setVoiceProgress((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlayingVoice]);

  useEffect(() => {
    if (isPlayingVoice && voiceProgress >= duration) {
      setIsPlayingVoice(false);
      setVoiceProgress(0);
    }
  }, [isPlayingVoice, voiceProgress, duration]);

  const openMediaUrl = (url?: string, title?: string) => {
    if (!url) {
      Alert.alert(title || 'Tệp đính kèm', 'Tệp đang tải lên hoặc chưa sẵn sàng.');
      return;
    }
    Linking.openURL(url).catch(() =>
      Alert.alert('Không thể mở tệp', 'Thiết bị chưa có ứng dụng hỗ trợ định dạng này.'),
    );
  };

  if (message.type === 'system') {
    return (
      <View style={styles.systemWrap}>
        <View style={styles.systemPill}>
          <Text style={styles.systemText}>{message.content}</Text>
        </View>
      </View>
    );
  }

  const renderStatus = () => {
    if (!isMe) {
      return null;
    }
    if (message.status === 'failed') {
      return (
        <TouchableOpacity
          style={styles.statusRow}
          onPress={() => onRetry?.(message)}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Text style={[styles.statusText, styles.statusFailed]}>
            ! Gửi thất bại • Nhấn để thử lại
          </Text>
        </TouchableOpacity>
      );
    }
    if (!isLastOwnMessage && message.status !== 'sending') {
      return null;
    }
    let label = 'Đã gửi';
    let icon = '✓';
    if (message.status === 'sending') {
      label = 'Đang gửi...';
      icon = '○';
    } else if (message.status === 'seen') {
      label = 'Đã xem';
      icon = '✓✓';
    }
    return (
      <View style={styles.statusRow}>
        <Text
          style={[
            styles.statusText,
            message.status === 'seen' && styles.statusSeen,
          ]}
        >
          {icon} {label}
        </Text>
      </View>
    );
  };

  const renderReplyPreview = () => {
    if (!message.replyTo || message.isRecalled) {
      return null;
    }
    return (
      <View style={styles.replyBox}>
        <Text style={styles.replyAuthor} numberOfLines={1}>
          {message.replyTo.senderName || 'Tin nhắn gốc'}
        </Text>
        <Text style={styles.replyContent} numberOfLines={1}>
          {message.replyTo.content}
        </Text>
      </View>
    );
  };

  const renderReactions = () => {
    if (message.isRecalled || !message.reactions || message.reactions.length === 0) {
      return null;
    }
    const myIdStr = myUserId ? String(myUserId) : CURRENT_USER_ID;
    return (
      <View style={[styles.reactionsRow, isMe && styles.reactionsRowMe]}>
        {message.reactions.map((r) => {
          const reactedByMe =
            r.userIds.includes(myIdStr) || r.userIds.includes(CURRENT_USER_ID);
          return (
            <TouchableOpacity
              key={r.emoji}
              style={[
                styles.reactionPill,
                reactedByMe && styles.reactionPillActive,
              ]}
              onPress={() => onToggleReaction?.(message, r.emoji)}
              activeOpacity={0.75}
            >
              <Text style={styles.reactionEmoji}>{r.emoji}</Text>
              {r.userIds.length > 1 && (
                <Text style={styles.reactionCount}>{r.userIds.length}</Text>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const renderBody = () => {
    if (message.isRecalled) {
      return (
        <View
          style={[
            styles.bubble,
            styles.recalledBubble,
            isMe ? styles.bubbleMe : styles.bubbleOther,
          ]}
        >
          <Text style={styles.recalledText}>Tin nhắn đã được thu hồi</Text>
          <Text style={[styles.timeText, isMe && styles.timeMe]}>
            {formatClockTime(message.createdAt)}
          </Text>
        </View>
      );
    }

    switch (message.type) {
      case 'sticker':
        return (
          <View style={styles.stickerBox}>
            {message.stickerUrl ? (
              <Image
                source={{ uri: message.stickerUrl }}
                style={styles.stickerImg}
                resizeMode="contain"
              />
            ) : (
              <Text style={styles.stickerEmoji}>
                {message.stickerEmoji ?? '😊'}
              </Text>
            )}
            {message.stickerLabel && (
              <Text style={styles.stickerLabel}>{message.stickerLabel}</Text>
            )}
            <Text style={styles.stickerTime}>
              {formatClockTime(message.createdAt)}
            </Text>
          </View>
        );

      case 'image':
        return (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => message.imageUrl && onPressImage?.(message.imageUrl)}
            style={[styles.mediaBubble, isMe ? styles.bubbleMe : styles.bubbleOther]}
          >
            {message.imageUrl ? (
              <Image
                source={{ uri: message.imageUrl }}
                style={styles.messageImage}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.messageImage, styles.imagePlaceholder]}>
                <Text style={{ fontSize: 32 }}>🖼️</Text>
              </View>
            )}
            <View style={styles.imageTimePill}>
              <Text style={styles.imageTimeText}>
                {formatClockTime(message.createdAt)}
              </Text>
            </View>
          </TouchableOpacity>
        );

      case 'file':
        return (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => openMediaUrl(message.fileUrl, message.fileName)}
            style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleOther]}
          >
            <View style={styles.fileRow}>
              <View style={styles.fileIconBadge}>
                <Text style={styles.fileExtText}>{message.fileExt ?? 'FILE'}</Text>
              </View>
              <View style={styles.fileMeta}>
                <Text style={styles.fileName} numberOfLines={2}>
                  {message.fileName ?? 'Tài liệu đính kèm'}
                </Text>
                <Text style={styles.fileSize}>
                  {message.fileSize ? `${message.fileSize} • ` : ''}
                  {message.status === 'sending' ? 'Đang tải lên...' : 'Nhấn để mở / tải'}
                </Text>
              </View>
            </View>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {formatClockTime(message.createdAt)}
            </Text>
          </TouchableOpacity>
        );

      case 'video':
        return (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => openMediaUrl(message.fileUrl, message.fileName || 'Video')}
            style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleOther]}
          >
            <View style={styles.fileRow}>
              <View style={[styles.fileIconBadge, { backgroundColor: '#0284C7' }]}>
                <Text style={{ fontSize: 18 }}>🎬</Text>
              </View>
              <View style={styles.fileMeta}>
                <Text style={styles.fileName} numberOfLines={2}>
                  {message.fileName || 'Video đính kèm'}
                </Text>
                <Text style={styles.fileSize}>
                  {message.fileSize ? `${message.fileSize} • ` : ''}
                  {message.status === 'sending' ? 'Đang tải lên...' : 'Nhấn để xem video'}
                </Text>
              </View>
            </View>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {formatClockTime(message.createdAt)}
            </Text>
          </TouchableOpacity>
        );

      case 'call': {
        const info = message.callInfo;
        const isVideo = info?.mediaType === 'video';
        let label = isVideo ? 'Cuộc gọi video' : 'Cuộc gọi thoại';
        let sub = '';
        if (info?.status === 'missed') {
          sub = 'Cuộc gọi nhỡ';
        } else if (info?.status === 'rejected') {
          sub = 'Đã từ chối';
        } else if (info?.status === 'cancelled') {
          sub = 'Đã hủy';
        } else if (info?.status === 'busy') {
          sub = 'Người nhận đang bận';
        } else if (info?.durationSec && info.durationSec > 0) {
          sub = formatVoiceDuration(info.durationSec);
        } else {
          sub = 'Đã kết thúc';
        }
        const isMissed = info?.status === 'missed' || info?.status === 'rejected';
        return (
          <View
            style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleOther]}
          >
            <View style={styles.fileRow}>
              <View
                style={[
                  styles.fileIconBadge,
                  {
                    backgroundColor: isMissed ? '#FEE2E2' : Theme.colors.primaryTint,
                  },
                ]}
              >
                <Text style={{ fontSize: 18 }}>{isVideo ? '📹' : '📞'}</Text>
              </View>
              <View style={styles.fileMeta}>
                <Text style={styles.fileName}>{label}</Text>
                <Text
                  style={[
                    styles.fileSize,
                    isMissed && { color: Theme.colors.danger },
                  ]}
                >
                  {sub}
                </Text>
              </View>
            </View>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {formatClockTime(message.createdAt)}
            </Text>
          </View>
        );
      }

      case 'voice':
      case 'audio': {
        const playedRatio = duration > 0 ? voiceProgress / duration : 0;
        const activeBars = Math.floor(playedRatio * WAVE_BARS.length);
        return (
          <View
            style={[
              styles.bubble,
              styles.voiceBubble,
              isMe ? styles.bubbleMe : styles.bubbleOther,
            ]}
          >
            <View style={styles.voiceRow}>
              <TouchableOpacity
                style={styles.voicePlayBtn}
                onPress={() => {
                  if (message.fileUrl) {
                    openMediaUrl(message.fileUrl, message.fileName || 'Âm thanh');
                  } else {
                    setIsPlayingVoice((v) => !v);
                  }
                }}
              >
                <Text style={styles.voicePlayIcon}>
                  {isPlayingVoice ? '❚❚' : '▶'}
                </Text>
              </TouchableOpacity>

              <View style={styles.waveContainer}>
                {WAVE_BARS.map((h, i) => (
                  <View
                    key={i}
                    style={[
                      styles.waveBar,
                      {
                        height: h,
                        backgroundColor:
                          i <= activeBars && isPlayingVoice
                            ? Theme.colors.primaryDark
                            : Theme.colors.primaryLight,
                      },
                    ]}
                  />
                ))}
              </View>

              <Text style={styles.voiceDuration}>
                {formatVoiceDuration(isPlayingVoice ? voiceProgress : duration)}
              </Text>
            </View>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {formatClockTime(message.createdAt)}
            </Text>
          </View>
        );
      }

      case 'location':
        return (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() =>
              Alert.alert(
                message.locationName ?? 'Vị trí đã chia sẻ',
                message.locationAddress ?? 'Đang mở bản đồ...',
              )
            }
            style={[
              styles.bubble,
              styles.locationBubble,
              isMe ? styles.bubbleMe : styles.bubbleOther,
            ]}
          >
            <View style={styles.locationMapPreview}>
              <Text style={styles.locationPin}>📍</Text>
              <Text style={styles.locationMapLabel}>Vị trí trực tiếp</Text>
            </View>
            <Text style={styles.locationTitle}>
              {message.locationName ?? 'Địa điểm đã ghim'}
            </Text>
            <Text style={styles.locationAddress} numberOfLines={2}>
              {message.locationAddress ?? 'TP. Hồ Chí Minh'}
            </Text>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {formatClockTime(message.createdAt)}
            </Text>
          </TouchableOpacity>
        );

      default:
        return (
          <View
            style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleOther]}
          >
            {!isMe && isGroup && showSenderInfo && (
              <Text style={styles.senderName}>{message.senderName}</Text>
            )}
            {renderReplyPreview()}
            <Text style={styles.messageText}>{message.content}</Text>
            <Text style={[styles.timeText, isMe && styles.timeMe]}>
              {message.editedAt ? 'đã chỉnh sửa • ' : ''}
              {formatClockTime(message.createdAt)}
            </Text>
          </View>
        );
    }
  };

  return (
    <View style={[styles.container, isMe ? styles.alignRight : styles.alignLeft]}>
      <View style={[styles.row, isMe && styles.rowReverse]}>
        {!isMe && (
          <View style={styles.avatarCol}>
            {showSenderInfo ? (
              <Avatar name={message.senderName} size={32} />
            ) : (
              <View style={{ width: 32 }} />
            )}
          </View>
        )}

        <View style={[styles.bubbleCol, isMe && styles.bubbleColMe]}>
          {!isMe &&
            isGroup &&
            showSenderInfo &&
            message.type !== 'text' && (
              <Text style={styles.senderNameOutside}>{message.senderName}</Text>
            )}
          <Pressable
            delayLongPress={260}
            onLongPress={() => {
              if (!message.isRecalled && message.status !== 'sending') {
                onLongPress?.(message);
              }
            }}
          >
            {renderBody()}
          </Pressable>
          {renderReactions()}
          {renderStatus()}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  systemWrap: {
    alignItems: 'center',
    marginVertical: 6,
    paddingHorizontal: 20,
  },
  systemPill: {
    backgroundColor: 'rgba(46, 127, 217, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Theme.radius.pill,
  },
  systemText: {
    fontSize: 12,
    color: Theme.colors.primaryDark,
    textAlign: 'center',
    fontWeight: '500',
  },
  container: {
    marginVertical: 3,
    paddingHorizontal: 12,
  },
  alignLeft: {
    alignItems: 'flex-start',
  },
  alignRight: {
    alignItems: 'flex-end',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    maxWidth: '84%',
  },
  rowReverse: {
    flexDirection: 'row-reverse',
  },
  avatarCol: {
    marginRight: 8,
    marginBottom: 2,
  },
  bubbleCol: {
    flexShrink: 1,
    alignItems: 'flex-start',
  },
  bubbleColMe: {
    alignItems: 'flex-end',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderWidth: 1,
  },
  bubbleMe: {
    backgroundColor: Theme.colors.bubbleMe,
    borderColor: Theme.colors.bubbleMeBorder,
    borderBottomRightRadius: 5,
  },
  bubbleOther: {
    backgroundColor: Theme.colors.bubbleOther,
    borderColor: Theme.colors.bubbleOtherBorder,
    borderBottomLeftRadius: 5,
  },
  senderName: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
    marginBottom: 3,
  },
  senderNameOutside: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
    marginBottom: 3,
    marginLeft: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 21,
    color: Theme.colors.textPrimary,
  },
  timeText: {
    fontSize: 10.5,
    color: Theme.colors.textMuted,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  timeMe: {
    color: '#5B82A8',
  },
  statusRow: {
    marginTop: 3,
    marginRight: 2,
  },
  statusText: {
    fontSize: 11,
    color: Theme.colors.textMuted,
    fontWeight: '500',
  },
  statusSeen: {
    color: Theme.colors.primaryDark,
  },
  statusFailed: {
    color: Theme.colors.danger,
    fontWeight: '600',
  },
  // Sticker
  stickerBox: {
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  stickerEmoji: {
    fontSize: 64,
    lineHeight: 74,
  },
  stickerImg: {
    width: 112,
    height: 112,
  },
  stickerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  stickerTime: {
    fontSize: 10.5,
    color: Theme.colors.textMuted,
    marginTop: 3,
  },
  // Image
  mediaBubble: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  messageImage: {
    width: 220,
    height: 165,
    backgroundColor: Theme.colors.primarySoft,
  },
  imagePlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageTimePill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  imageTimeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  // File
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 200,
  },
  fileIconBadge: {
    width: 42,
    height: 46,
    borderRadius: 10,
    backgroundColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fileExtText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  fileMeta: {
    flex: 1,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  fileSize: {
    fontSize: 11.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  // Voice
  voiceBubble: {
    minWidth: 210,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voicePlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  voicePlayIcon: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  waveContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 26,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  voiceDuration: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.primaryDark,
    minWidth: 32,
    textAlign: 'right',
  },
  // Location
  locationBubble: {
    width: 230,
    padding: 8,
  },
  locationMapPreview: {
    height: 82,
    borderRadius: 12,
    backgroundColor: '#CFE7FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationPin: {
    fontSize: 28,
  },
  locationMapLabel: {
    fontSize: 11,
    color: Theme.colors.primaryDark,
    fontWeight: '600',
    marginTop: 2,
  },
  locationTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  locationAddress: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  // Recalled / Reply / Reactions
  recalledBubble: {
    opacity: 0.8,
  },
  recalledText: {
    fontSize: 14,
    fontStyle: 'italic',
    color: Theme.colors.textMuted,
  },
  replyBox: {
    borderLeftWidth: 3,
    borderLeftColor: Theme.colors.primaryDark,
    backgroundColor: 'rgba(46, 127, 217, 0.08)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 6,
  },
  replyAuthor: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  replyContent: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  reactionsRowMe: {
    justifyContent: 'flex-end',
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    borderRadius: Theme.radius.pill,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 7,
    paddingVertical: 2,
    gap: 3,
  },
  reactionPillActive: {
    backgroundColor: Theme.colors.primaryTint,
    borderColor: Theme.colors.primary,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '700',
    color: Theme.colors.textSecondary,
  },
});
