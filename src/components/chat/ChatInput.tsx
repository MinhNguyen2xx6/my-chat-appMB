import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme } from '../../config/theme';
import { getStickers } from '../../services/api/conversations';
import { Message } from '../../types';
import { formatVoiceDuration } from '../../utils/formatDate';
import { resolveMediaUrl } from '../../utils/url';

export interface StickerChoice {
  id?: string;
  packId?: string;
  emoji: string;
  label: string;
  url?: string;
}

interface ChatInputProps {
  disabled?: boolean;
  disabledText?: string;
  replyingTo?: Message | null;
  onCancelReply?: () => void;
  editingMessage?: Message | null;
  onCancelEdit?: () => void;
  onSaveEdit?: (messageId: string, newText: string) => void;
  onTypingChange?: (isTyping: boolean) => void;
  onSendText: (text: string) => void;
  onSendSticker: (sticker: StickerChoice) => void;
  onSendImage: () => void;
  onSendFile: () => void;
  onSendLocation: () => void;
  onSendVoice: (durationSec: number, audioUri?: string) => void;
}

const EMOJIS = [
  '😊', '😂', '🥰', '😍', '🤩', '🥳', '😎', '🙌',
  '👍', '🩵', '🔥', '✨', '🎉', '🙏', '☕', '🚀',
  '😢', '😮', '🤔', '😴', '💯', '👌', '🌸', '🌈',
];

const FALLBACK_STICKERS: StickerChoice[] = [
  { id: 'st_hello', packId: 'vn_basic', emoji: '🐻', label: 'Chào bạn!' },
  { id: 'st_awesome', packId: 'vn_basic', emoji: '🥳', label: 'Tuyệt vời!' },
  { id: 'st_love', packId: 'vn_basic', emoji: '🫶', label: 'Yêu thương' },
  { id: 'st_go', packId: 'vn_basic', emoji: '🚀', label: 'Triển thôi!' },
  { id: 'st_coffee', packId: 'vn_basic', emoji: '☕', label: 'Cà phê nhé' },
  { id: 'st_sleep', packId: 'vn_basic', emoji: '😴', label: 'Ngủ ngon' },
  { id: 'st_clap', packId: 'vn_basic', emoji: '👏', label: 'Xuất sắc' },
  { id: 'st_thanks', packId: 'vn_basic', emoji: '🙏', label: 'Cảm ơn nha' },
];

type DrawerMode = 'none' | 'emoji' | 'attach';

const loadAudioRecorder = (): any => {
  try {
    const mod = require('react-native-audio-recorder-player');
    const Cls = mod?.default || mod;
    return typeof Cls === 'function' ? new Cls() : Cls;
  } catch {
    return null;
  }
};

export default function ChatInput({
  disabled = false,
  disabledText,
  replyingTo,
  onCancelReply,
  editingMessage,
  onCancelEdit,
  onSaveEdit,
  onTypingChange,
  onSendText,
  onSendSticker,
  onSendImage,
  onSendFile,
  onSendLocation,
  onSendVoice,
}: ChatInputProps) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [drawer, setDrawer] = useState<DrawerMode>('none');
  const [emojiTab, setEmojiTab] = useState<'emoji' | 'sticker'>('emoji');
  const [stickers, setStickers] = useState<StickerChoice[]>(FALLBACK_STICKERS);
  const [stickersLoaded, setStickersLoaded] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<any>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isTypingRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (drawer !== 'emoji' || emojiTab !== 'sticker' || stickersLoaded) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await getStickers();
        const packs = Array.isArray(data?.packs)
          ? data.packs
          : Array.isArray(data?.stickers)
            ? data.stickers
            : Array.isArray(data)
              ? data
              : [];
        const flattened: StickerChoice[] = [];
        for (const p of packs) {
          if (Array.isArray(p?.stickers)) {
            for (const s of p.stickers) {
              flattened.push({
                id: String(s.id || s._id || ''),
                packId: String(p.id || p._id || ''),
                emoji: s.emoji || '😊',
                label: s.label || s.name || p.name || '',
                url: resolveMediaUrl(s.url),
              });
            }
          } else if (p && (p.id || p.emoji || p.url)) {
            flattened.push({
              id: String(p.id || p._id || ''),
              packId: p.packId,
              emoji: p.emoji || '😊',
              label: p.label || p.name || '',
              url: resolveMediaUrl(p.url),
            });
          }
        }
        if (!cancelled && flattened.length > 0) {
          setStickers(flattened);
        }
      } catch {
        // Dùng bộ sticker mặc định khi ngoại tuyến
      } finally {
        if (!cancelled) {
          setStickersLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [drawer, emojiTab, stickersLoaded]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) {
        clearInterval(recordTimerRef.current);
      }
      if (recorderRef.current) {
        recorderRef.current.stopRecorder?.().catch?.(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.content);
    }
  }, [editingMessage]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      if (isTypingRef.current) {
        isTypingRef.current = false;
        onTypingChange?.(false);
      }
    };
  }, [onTypingChange]);

  const stopTypingNow = () => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange?.(false);
    }
  };

  const handleChangeText = (value: string) => {
    setText(value);
    if (!onTypingChange) return;
    if (value.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTypingChange(true);
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        isTypingRef.current = false;
        typingTimerRef.current = null;
        onTypingChange(false);
      }, 2500);
    } else {
      stopTypingNow();
    }
  };

  const showComingSoon = (featureName: string) => {
    Alert.alert(
      'Đang phát triển',
      `Tính năng "${featureName}" hiện đang được phát triển và sẽ sớm ra mắt.`,
    );
  };

  const toggleDrawer = (target: 'emoji' | 'attach') => {
    setDrawer((prev) => {
      const next = prev === target ? 'none' : target;
      if (next !== 'none') {
        Keyboard.dismiss();
      }
      return next;
    });
  };

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    stopTypingNow();
    if (editingMessage && onSaveEdit) {
      onSaveEdit(editingMessage.id, trimmed);
      setText('');
      return;
    }
    onSendText(trimmed);
    setText('');
  };

  const handleStartRecord = async () => {
    setDrawer('none');
    Keyboard.dismiss();
    const rec = loadAudioRecorder();
    if (!rec?.startRecorder) {
      // Không chạy bộ đếm giả nếu thiết bị chưa liên kết module thu âm native
      onSendVoice(0, undefined);
      return;
    }
    try {
      recorderRef.current = rec;
      await rec.startRecorder();
    } catch {
      recorderRef.current = null;
      onSendVoice(0, undefined);
      return;
    }
    setRecordSec(0);
    setIsRecording(true);
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
    }
    recordTimerRef.current = setInterval(() => {
      setRecordSec((prev) => prev + 1);
    }, 1000);
  };

  const handleCancelRecord = async () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current?.stopRecorder) {
      try {
        await recorderRef.current.stopRecorder();
      } catch {
        // ignore
      }
      recorderRef.current = null;
    }
    setIsRecording(false);
    setRecordSec(0);
  };

  const handleFinishRecord = async () => {
    const duration = Math.max(1, recordSec);
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    let audioUri: string | undefined;
    if (recorderRef.current?.stopRecorder) {
      try {
        const res = await recorderRef.current.stopRecorder();
        if (typeof res === 'string' && res.length > 0) {
          audioUri = res;
        }
      } catch {
        // ignore
      }
      recorderRef.current = null;
    }
    setIsRecording(false);
    setRecordSec(0);
    onSendVoice(duration, audioUri);
  };

  if (disabled) {
    return (
      <View
        style={[
          styles.disabledBar,
          { paddingBottom: Math.max(insets.bottom, 12) },
        ]}
      >
        <Text style={styles.disabledText}>
          {disabledText ?? 'Bạn không thể gửi tin nhắn cho cuộc trò chuyện này.'}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.wrapper,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      {(editingMessage || replyingTo) && (
        <View style={styles.contextBanner}>
          <View style={styles.contextAccent} />
          <View style={styles.contextBody}>
            <Text style={styles.contextTitle} numberOfLines={1}>
              {editingMessage
                ? 'Đang chỉnh sửa tin nhắn'
                : `Đang trả lời ${replyingTo?.senderName || 'tin nhắn'}`}
            </Text>
            <Text style={styles.contextPreview} numberOfLines={1}>
              {editingMessage ? editingMessage.content : replyingTo?.content}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.contextClose}
            onPress={() => {
              if (editingMessage) {
                setText('');
                onCancelEdit?.();
              } else {
                onCancelReply?.();
              }
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.contextCloseText}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      {isRecording ? (
        <View style={styles.recordBar}>
          <TouchableOpacity
            style={styles.recordCancelBtn}
            onPress={handleCancelRecord}
          >
            <Text style={styles.recordCancelText}>Hủy</Text>
          </TouchableOpacity>
          <View style={styles.recordCenter}>
            <View style={styles.recordDot} />
            <Text style={styles.recordTimer}>
              {formatVoiceDuration(recordSec)}
            </Text>
            <Text style={styles.recordHint}>Đang ghi âm...</Text>
          </View>
          <TouchableOpacity
            style={styles.sendBtn}
            onPress={handleFinishRecord}
            accessibilityLabel="Gửi tin nhắn thoại"
          >
            <Text style={styles.sendBtnText}>➤</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.inputBar}>
          <TouchableOpacity
            style={[
              styles.iconBtn,
              drawer === 'emoji' && styles.iconBtnActive,
            ]}
            onPress={() => toggleDrawer('emoji')}
            accessibilityLabel="Biểu tượng cảm xúc"
          >
            <Text style={styles.iconText}>😊</Text>
          </TouchableOpacity>

          <View style={styles.textInputWrap}>
            <TextInput
              style={styles.textInput}
              value={text}
              onChangeText={handleChangeText}
              onFocus={() => setDrawer('none')}
              onBlur={stopTypingNow}
              placeholder={editingMessage ? 'Sửa tin nhắn...' : 'Tin nhắn...'}
              placeholderTextColor={Theme.colors.textMuted}
              multiline
              maxLength={2000}
            />
          </View>

          <TouchableOpacity
            style={[
              styles.iconBtn,
              drawer === 'attach' && styles.iconBtnActive,
            ]}
            onPress={() => toggleDrawer('attach')}
            accessibilityLabel="Đính kèm"
          >
            <Text style={styles.iconText}>📎</Text>
          </TouchableOpacity>

          {text.trim().length > 0 ? (
            <TouchableOpacity
              style={styles.sendBtn}
              onPress={handleSend}
              accessibilityLabel="Gửi tin nhắn"
            >
              <Text style={styles.sendBtnText}>➤</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.micBtn}
              onPress={handleStartRecord}
              accessibilityLabel="Ghi âm tin nhắn thoại"
            >
              <Text style={styles.iconText}>🎙️</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Emoji / Sticker Drawer */}
      {drawer === 'emoji' && (
        <View style={styles.drawer}>
          <View style={styles.drawerTabs}>
            <TouchableOpacity
              style={[
                styles.drawerTab,
                emojiTab === 'emoji' && styles.drawerTabActive,
              ]}
              onPress={() => setEmojiTab('emoji')}
            >
              <Text
                style={[
                  styles.drawerTabText,
                  emojiTab === 'emoji' && styles.drawerTabTextActive,
                ]}
              >
                Emoji
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.drawerTab,
                emojiTab === 'sticker' && styles.drawerTabActive,
              ]}
              onPress={() => setEmojiTab('sticker')}
            >
              <Text
                style={[
                  styles.drawerTabText,
                  emojiTab === 'sticker' && styles.drawerTabTextActive,
                ]}
              >
                Sticker
              </Text>
            </TouchableOpacity>
          </View>

          {emojiTab === 'sticker' ? (
            <ScrollView
              contentContainerStyle={styles.stickerGrid}
              showsVerticalScrollIndicator={false}
            >
              {stickers.map((s, idx) => (
                <TouchableOpacity
                  key={s.id || `${s.label}_${idx}`}
                  style={styles.stickerItem}
                  onPress={() => {
                    onSendSticker(s);
                    setDrawer('none');
                  }}
                >
                  {s.url ? (
                    <Image
                      source={{ uri: s.url }}
                      style={styles.stickerImgThumb}
                      resizeMode="contain"
                    />
                  ) : (
                    <Text style={styles.stickerItemEmoji}>{s.emoji}</Text>
                  )}
                  <Text style={styles.stickerItemLabel} numberOfLines={1}>
                    {s.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.emojiGrid}>
              {EMOJIS.map((em) => (
                <TouchableOpacity
                  key={em}
                  style={styles.emojiItem}
                  onPress={() => setText((prev) => prev + em)}
                >
                  <Text style={styles.emojiChar}>{em}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Attachment Drawer */}
      {drawer === 'attach' && (
        <View style={styles.attachDrawer}>
          <TouchableOpacity
            style={styles.attachItem}
            onPress={() => {
              setDrawer('none');
              onSendImage();
            }}
          >
            <View style={[styles.attachCircle, { backgroundColor: '#DCEEFF' }]}>
              <Text style={styles.attachEmoji}>🖼️</Text>
            </View>
            <Text style={styles.attachLabel}>Hình ảnh</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.attachItem}
            onPress={() => {
              setDrawer('none');
              onSendFile();
            }}
          >
            <View style={[styles.attachCircle, { backgroundColor: '#E0F2FE' }]}>
              <Text style={styles.attachEmoji}>📄</Text>
            </View>
            <Text style={styles.attachLabel}>Tài liệu</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.attachItem}
            onPress={() => {
              setDrawer('none');
              onSendLocation();
            }}
          >
            <View style={[styles.attachCircle, { backgroundColor: '#DCFCE7' }]}>
              <Text style={styles.attachEmoji}>📍</Text>
            </View>
            <Text style={styles.attachLabel}>Vị trí</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.attachItem}
            onPress={handleStartRecord}
          >
            <View style={[styles.attachCircle, { backgroundColor: '#FEF3C7' }]}>
              <Text style={styles.attachEmoji}>🎙️</Text>
            </View>
            <Text style={styles.attachLabel}>Ghi âm</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: Theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: Theme.colors.primaryTint,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    gap: 8,
  },
  contextAccent: {
    width: 3,
    height: 28,
    borderRadius: 2,
    backgroundColor: Theme.colors.primaryDark,
  },
  contextBody: {
    flex: 1,
  },
  contextTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  contextPreview: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
  },
  contextClose: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contextCloseText: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.textSecondary,
  },
  recordBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  recordCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radius.pill,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  recordCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.danger,
  },
  recordCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  recordDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Theme.colors.danger,
  },
  recordTimer: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  recordHint: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
  },
  stickerImgThumb: {
    width: 44,
    height: 44,
  },
  disabledBar: {
    backgroundColor: Theme.colors.surfaceAlt,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  disabledText: {
    color: Theme.colors.textSecondary,
    fontSize: 13.5,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnActive: {
    backgroundColor: Theme.colors.primaryTint,
  },
  iconText: {
    fontSize: 21,
  },
  textInputWrap: {
    flex: 1,
    backgroundColor: Theme.colors.primaryTint,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 38,
    maxHeight: 110,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  textInput: {
    fontSize: 15,
    color: Theme.colors.textPrimary,
    paddingVertical: 0,
  },
  micBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Theme.colors.primaryTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  // Recording bar
  recordingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFF5F6',
  },
  cancelRecBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#FFE4E6',
  },
  cancelRecText: {
    color: Theme.colors.danger,
    fontWeight: '600',
    fontSize: 13.5,
  },
  recordingCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Theme.colors.badgeRed,
  },
  recordingText: {
    color: Theme.colors.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  sendRecBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: Theme.colors.primary,
  },
  sendRecText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13.5,
  },
  // Drawers
  drawer: {
    height: 215,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.divider,
    backgroundColor: Theme.colors.surfaceAlt,
  },
  drawerTabs: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  drawerTab: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: Theme.radius.pill,
  },
  drawerTabActive: {
    backgroundColor: Theme.colors.primarySoft,
  },
  drawerTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  drawerTabTextActive: {
    color: Theme.colors.primaryDark,
  },
  stickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 10,
    justifyContent: 'space-between',
  },
  stickerItem: {
    width: '23%',
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.colors.surface,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  stickerItemEmoji: {
    fontSize: 30,
  },
  stickerItemLabel: {
    fontSize: 10.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  emojiItem: {
    width: '12.5%',
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emojiChar: {
    fontSize: 24,
  },
  attachDrawer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.divider,
    backgroundColor: Theme.colors.surfaceAlt,
  },
  attachItem: {
    alignItems: 'center',
    gap: 6,
  },
  attachCircle: {
    width: 54,
    height: 54,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  attachEmoji: {
    fontSize: 24,
  },
  attachLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  devOpacity: {
    opacity: 0.72,
  },
  devTag: {
    fontSize: 9.5,
    fontWeight: '700',
    color: Theme.colors.warning,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    overflow: 'hidden',
  },
});
