import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import * as convApi from '../../services/api/conversations';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { MainStackParamList, Member, Message } from '../../types';
import { resolveMediaUrl } from '../../utils/url';

type InfoRouteProp = RouteProp<MainStackParamList, 'ConversationInfo'>;
type NavProp = NativeStackNavigationProp<MainStackParamList>;

const EMPTY_MESSAGES: Message[] = [];

export default function ConversationInfoScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavProp>();
  const route = useRoute<InfoRouteProp>();
  const { conversationId } = route.params;

  const myUserId = useAuthStore((s) => s.user?._id);
  const conversation = useChatStore((s) =>
    s.conversations.find((c) => c.id === conversationId),
  );
  const rawMessages = useChatStore(
    (s) => s.messagesByConversation[conversationId],
  );
  const messages = rawMessages || EMPTY_MESSAGES;
  const {
    friends,
    toggleMuteConversation,
    togglePinConversation,
    leaveGroup,
    clearConversationHistory,
    removeFriend,
    blockUser,
    unblockUser,
    updateGroup,
    updateGroupAvatar,
    addGroupMembers,
    removeGroupMember,
    updateGroupAdmin,
  } = useChatStore();

  // Group management modals
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [addMembersOpen, setAddMembersOpen] = useState(false);
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [serverMedia, setServerMedia] = useState<Message[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await convApi.getConversationMedia(conversationId);
        const raw = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.media)
            ? data.media
            : Array.isArray(data?.messages)
              ? data.messages
              : [];
        if (!cancelled && raw.length > 0) {
          const mapped: Message[] = raw.map((m: any) => {
            const att = m.attachment || {};
            const attUrl = resolveMediaUrl(att.url || m.url);
            const imageUrl =
              resolveMediaUrl(m.imageUrl) ??
              (m.type === 'image' ? attUrl : undefined);
            const rawType = m.type === 'audio' ? 'voice' : m.type || 'file';
            return {
              id: String(m._id || m.id),
              conversationId,
              senderId: String(m.sender?._id || m.sender || ''),
              senderName: m.sender?.displayName || '',
              type: rawType,
              content: m.text || att.fileName || m.fileName || '',
              createdAt: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
              status: 'seen',
              imageUrl,
              fileUrl: attUrl,
              fileName: att.fileName || m.fileName,
              fileExt:
                att.fileName?.split('.').pop()?.toUpperCase()?.slice(0, 6) ||
                'FILE',
            };
          });
          setServerMedia(mapped);
        }
      } catch {
        // Giữ fallback từ messages cache khi ngoại tuyến
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const isOwner = Boolean(
    conversation?.isGroup &&
      myUserId &&
      conversation.createdBy &&
      String(conversation.createdBy) === String(myUserId),
  );

  const isAdmin = Boolean(
    isOwner ||
      (conversation?.isGroup &&
        myUserId &&
        (conversation.admins || []).some(
          (a) => String(a) === String(myUserId),
        )),
  );

  const canInviteMembers = Boolean(
    conversation?.isGroup && (isAdmin || conversation.allowMemberInvite),
  );

  const matchedFriend = useMemo(() => {
    if (!conversation || conversation.isGroup) return null;
    const otherIds = conversation.members.map((m) => m.id);
    return friends.find((f) => otherIds.includes(f.id)) ?? null;
  }, [conversation, friends]);

  const invitableFriends = useMemo(() => {
    if (!conversation?.isGroup) return [];
    const memberIds = new Set(conversation.members.map((m) => m.id));
    return friends.filter((f) => !memberIds.has(f.id));
  }, [conversation, friends]);

  const mediaSource = serverMedia ?? messages;

  const sharedImages = useMemo(
    () => mediaSource.filter((m) => m.type === 'image' && m.imageUrl),
    [mediaSource],
  );

  const sharedFiles = useMemo(
    () =>
      mediaSource.filter(
        (m) => m.type === 'file' || m.type === 'video' || m.type === 'voice',
      ),
    [mediaSource],
  );

  if (!conversation) {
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

  const handleOpenRename = () => {
    if (!isAdmin) {
      Alert.alert(
        'Không có quyền',
        'Chỉ trưởng nhóm hoặc quản trị viên mới có thể đổi tên nhóm.',
      );
      return;
    }
    setRenameValue(conversation.name);
    setRenameOpen(true);
  };

  const handleConfirmRename = async () => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      Alert.alert('Thiếu tên nhóm', 'Vui lòng nhập tên nhóm hợp lệ.');
      return;
    }
    try {
      setBusy(true);
      await updateGroup(conversation.id, { name: trimmed });
      setRenameOpen(false);
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message || 'Không thể đổi tên nhóm.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleChangeGroupAvatar = async () => {
    if (!isAdmin) {
      Alert.alert(
        'Không có quyền',
        'Chỉ trưởng nhóm hoặc quản trị viên mới có thể đổi ảnh nhóm.',
      );
      return;
    }
    const res = await launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: 1,
      quality: 0.8,
    });
    if (res.didCancel || !res.assets?.[0]?.uri) return;
    const asset = res.assets[0];
    try {
      setBusy(true);
      await updateGroupAvatar(
        conversation.id,
        asset.uri!,
        asset.type,
        asset.fileName,
      );
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message || 'Không thể cập nhật ảnh nhóm.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAllowInvite = async (val: boolean) => {
    if (!isOwner) return;
    try {
      await updateGroup(conversation.id, { allowMemberInvite: val });
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message || 'Không thể cập nhật quyền mời.',
      );
    }
  };

  const handleConfirmAddMembers = async () => {
    if (selectedToAdd.length === 0) return;
    try {
      setBusy(true);
      await addGroupMembers(conversation.id, selectedToAdd);
      setSelectedToAdd([]);
      setAddMembersOpen(false);
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message || 'Không thể thêm thành viên.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMemberPress = (member: Member) => {
    if (!conversation.isGroup || !isAdmin) return;
    if (myUserId && member.id === String(myUserId)) return;
    if (member.role === 'owner') return;

    const actions: Array<{
      text: string;
      style?: 'default' | 'cancel' | 'destructive';
      onPress?: () => void;
    }> = [];

    if (isOwner) {
      const targetIsAdmin = member.role === 'admin';
      actions.push({
        text: targetIsAdmin ? 'Gỡ quyền quản trị viên' : 'Phong làm quản trị viên',
        onPress: async () => {
          try {
            await updateGroupAdmin(conversation.id, member.id, !targetIsAdmin);
          } catch (err: any) {
            Alert.alert(
              'Lỗi',
              err?.response?.data?.message || 'Không thể thay đổi quyền.',
            );
          }
        },
      });
    }

    if (isOwner || member.role === 'member') {
      actions.push({
        text: 'Xóa khỏi nhóm',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeGroupMember(conversation.id, member.id);
          } catch (err: any) {
            Alert.alert(
              'Lỗi',
              err?.response?.data?.message || 'Không thể xóa thành viên.',
            );
          }
        },
      });
    }

    if (actions.length === 0) return;
    actions.push({ text: 'Hủy', style: 'cancel' });
    Alert.alert(member.name, 'Chọn thao tác quản lý thành viên', actions);
  };

  const handleLeaveGroup = () => {
    Alert.alert(
      'Rời nhóm',
      `Bạn có chắc muốn rời khỏi nhóm "${conversation.name}"?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Rời nhóm',
          style: 'destructive',
          onPress: async () => {
            try {
              await leaveGroup(conversation.id);
              navigation.popToTop();
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message || 'Không thể rời nhóm lúc này.',
              );
            }
          },
        },
      ],
    );
  };

  const handleRemoveFriend = () => {
    if (!matchedFriend?.friendshipId) return;
    Alert.alert(
      'Hủy kết bạn',
      `Bạn có chắc muốn hủy kết bạn với "${conversation.name}"? Hai bạn sẽ không thể tiếp tục nhắn tin cho đến khi kết bạn lại.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Hủy kết bạn',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFriend(matchedFriend.friendshipId!);
              Alert.alert(
                'Thành công',
                `Đã hủy kết bạn với ${conversation.name}.`,
              );
              navigation.popToTop();
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message || 'Không thể hủy kết bạn',
              );
            }
          },
        },
      ],
    );
  };

  const handleClearHistory = () => {
    Alert.alert(
      'Xóa lịch sử trò chuyện',
      'Toàn bộ tin nhắn trong cuộc trò chuyện này sẽ bị xóa khỏi phía bạn.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa',
          style: 'destructive',
          onPress: async () => {
            try {
              await clearConversationHistory(conversation.id);
              Alert.alert('Thành công', 'Đã xóa lịch sử trò chuyện.');
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message ||
                  'Không thể xóa lịch sử trò chuyện. Vui lòng thử lại.',
              );
            }
          },
        },
      ],
    );
  };

  const handleOpenFile = (file: Message) => {
    if (!file.fileUrl) {
      Alert.alert('Thông báo', 'Tệp chưa sẵn sàng để mở.');
      return;
    }
    Linking.openURL(file.fileUrl).catch(() =>
      Alert.alert('Lỗi', 'Không thể mở liên kết tệp trên thiết bị này.'),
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
        >
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {conversation.isGroup ? 'Thông tin nhóm' : 'Tùy chọn hội thoại'}
        </Text>
        <View style={{ width: 34 }}>
          {busy && <ActivityIndicator size="small" color="#FFFFFF" />}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Card */}
        <View style={styles.heroCard}>
          <TouchableOpacity
            activeOpacity={conversation.isGroup && isAdmin ? 0.75 : 1}
            onPress={
              conversation.isGroup && isAdmin
                ? handleChangeGroupAvatar
                : undefined
            }
          >
            <Avatar
              name={conversation.name}
              uri={conversation.avatarUrl}
              size={78}
              isOnline={conversation.isOnline}
              isGroup={conversation.isGroup}
              members={conversation.members}
            />
            {conversation.isGroup && isAdmin && (
              <View style={styles.avatarEditBadge}>
                <Text style={{ fontSize: 12 }}>📷</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.heroNameRow}>
            <Text style={styles.heroName}>{conversation.name}</Text>
            {conversation.isGroup && isAdmin && (
              <TouchableOpacity
                style={styles.renameIconBtn}
                onPress={handleOpenRename}
              >
                <Text style={{ fontSize: 15 }}>✏️</Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={styles.heroSub}>
            {conversation.isGroup
              ? `${conversation.members.length} thành viên`
              : conversation.isOnline
                ? 'Đang hoạt động'
                : conversation.lastActiveText || 'Hoạt động gần đây'}
          </Text>

          {/* Quick Action Buttons */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              style={styles.quickItem}
              onPress={() => togglePinConversation(conversation.id)}
            >
              <View
                style={[
                  styles.quickCircle,
                  conversation.isPinned && styles.quickCircleActive,
                ]}
              >
                <Text style={styles.quickIcon}>📌</Text>
              </View>
              <Text style={styles.quickLabel}>
                {conversation.isPinned ? 'Bỏ ghim' : 'Ghim'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickItem}
              onPress={() => toggleMuteConversation(conversation.id)}
            >
              <View
                style={[
                  styles.quickCircle,
                  conversation.isMuted && styles.quickCircleActive,
                ]}
              >
                <Text style={styles.quickIcon}>
                  {conversation.isMuted ? '🔕' : '🔔'}
                </Text>
              </View>
              <Text style={styles.quickLabel}>
                {conversation.isMuted ? 'Bật TB' : 'Tắt TB'}
              </Text>
            </TouchableOpacity>

            {conversation.isGroup && canInviteMembers && (
              <TouchableOpacity
                style={styles.quickItem}
                onPress={() => {
                  setSelectedToAdd([]);
                  setAddMembersOpen(true);
                }}
              >
                <View style={styles.quickCircle}>
                  <Text style={styles.quickIcon}>👤+</Text>
                </View>
                <Text style={styles.quickLabel}>Thêm TV</Text>
              </TouchableOpacity>
            )}

            {conversation.isGroup && isAdmin && (
              <TouchableOpacity
                style={styles.quickItem}
                onPress={handleChangeGroupAvatar}
              >
                <View style={styles.quickCircle}>
                  <Text style={styles.quickIcon}>🖼️</Text>
                </View>
                <Text style={styles.quickLabel}>Ảnh nhóm</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Shared Media & Files */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Ảnh & File đã chia sẻ</Text>

          {sharedImages.length > 0 ? (
            <View style={styles.mediaGrid}>
              {sharedImages.map((img) => (
                <TouchableOpacity
                  key={img.id}
                  onPress={() =>
                    img.imageUrl && Linking.openURL(img.imageUrl).catch(() => {})
                  }
                >
                  <Image
                    source={{ uri: img.imageUrl }}
                    style={styles.mediaThumb}
                  />
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <Text style={styles.emptyMeta}>
              Chưa có hình ảnh nào được chia sẻ
            </Text>
          )}

          {sharedFiles.length > 0 && (
            <View style={styles.filesList}>
              {sharedFiles.map((file) => (
                <TouchableOpacity
                  key={file.id}
                  style={styles.fileRow}
                  onPress={() => handleOpenFile(file)}
                >
                  <View style={styles.fileBadge}>
                    <Text style={styles.fileBadgeText}>
                      {file.type === 'video'
                        ? 'VID'
                        : file.type === 'voice'
                          ? 'AUD'
                          : file.fileExt ?? 'FILE'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.fileName || file.content}
                    </Text>
                    <Text style={styles.fileSize}>
                      {file.fileSize || 'Tệp đính kèm'} • Nhấn để tải/mở
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Group Members */}
        {conversation.isGroup && (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>
                Thành viên nhóm ({conversation.members.length})
              </Text>
              {canInviteMembers && (
                <TouchableOpacity
                  style={styles.addSmallBtn}
                  onPress={() => {
                    setSelectedToAdd([]);
                    setAddMembersOpen(true);
                  }}
                >
                  <Text style={styles.addSmallBtnText}>+ Thêm</Text>
                </TouchableOpacity>
              )}
            </View>

            {conversation.members.map((m, idx) => (
              <TouchableOpacity
                key={m.id}
                activeOpacity={isAdmin && m.role !== 'owner' ? 0.7 : 1}
                onPress={() => handleMemberPress(m)}
                style={[
                  styles.memberRow,
                  idx < conversation.members.length - 1 && styles.rowDivider,
                ]}
              >
                <Avatar
                  name={m.name}
                  uri={m.avatarUrl}
                  size={40}
                  isOnline={m.isOnline}
                />
                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>
                    {m.name}
                    {myUserId && m.id === String(myUserId) ? ' (Bạn)' : ''}
                  </Text>
                  <Text style={styles.memberSub}>
                    {m.role === 'owner'
                      ? 'Trưởng nhóm'
                      : m.role === 'admin'
                        ? 'Quản trị viên'
                        : 'Thành viên'}
                  </Text>
                </View>
                {(m.role === 'owner' || m.role === 'admin') && (
                  <View style={styles.adminPill}>
                    <Text style={styles.adminPillText}>
                      {m.role === 'owner' ? 'Trưởng nhóm' : 'Admin'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            ))}

            {isAdmin && (
              <Text style={styles.memberHint}>
                Nhấn vào thành viên để phân quyền hoặc xóa khỏi nhóm.
              </Text>
            )}
          </View>
        )}

        {/* Settings Switches */}
        <View style={styles.card}>
          <View style={[styles.switchRow, styles.rowDivider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Tắt thông báo</Text>
              <Text style={styles.switchSub}>
                Không nhận chuông báo khi có tin nhắn mới
              </Text>
            </View>
            <Switch
              value={conversation.isMuted}
              onValueChange={() => toggleMuteConversation(conversation.id)}
              trackColor={{ false: '#CBD5E1', true: Theme.colors.primaryLight }}
              thumbColor={
                conversation.isMuted ? Theme.colors.primaryDark : '#FFFFFF'
              }
            />
          </View>

          <View
            style={[
              styles.switchRow,
              conversation.isGroup && isOwner && styles.rowDivider,
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Ghim trò chuyện</Text>
              <Text style={styles.switchSub}>
                Luôn hiển thị ở đầu danh sách Tin nhắn
              </Text>
            </View>
            <Switch
              value={conversation.isPinned}
              onValueChange={() => togglePinConversation(conversation.id)}
              trackColor={{ false: '#CBD5E1', true: Theme.colors.primaryLight }}
              thumbColor={
                conversation.isPinned ? Theme.colors.primaryDark : '#FFFFFF'
              }
            />
          </View>

          {conversation.isGroup && isOwner && (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>
                  Cho phép thành viên mời bạn bè
                </Text>
                <Text style={styles.switchSub}>
                  Thành viên thường có thể tự thêm người mới vào nhóm
                </Text>
              </View>
              <Switch
                value={Boolean(conversation.allowMemberInvite)}
                onValueChange={handleToggleAllowInvite}
                trackColor={{
                  false: '#CBD5E1',
                  true: Theme.colors.primaryLight,
                }}
                thumbColor={
                  conversation.allowMemberInvite
                    ? Theme.colors.primaryDark
                    : '#FFFFFF'
                }
              />
            </View>
          )}
        </View>

        {/* Danger Zone */}
        <View style={styles.card}>
          <TouchableOpacity
            style={[styles.dangerRow, styles.rowDivider]}
            onPress={handleClearHistory}
          >
            <Text style={styles.dangerIcon}>🧹</Text>
            <Text style={styles.dangerText}>Xóa lịch sử trò chuyện</Text>
          </TouchableOpacity>

          {conversation.isGroup ? (
            <TouchableOpacity
              style={styles.dangerRow}
              onPress={handleLeaveGroup}
            >
              <Text style={styles.dangerIcon}>🚪</Text>
              <Text style={styles.dangerText}>Rời nhóm</Text>
            </TouchableOpacity>
          ) : (
            <>
              {matchedFriend?.friendshipId && (
                <TouchableOpacity
                  style={[styles.dangerRow, styles.rowDivider]}
                  onPress={handleRemoveFriend}
                >
                  <Text style={styles.dangerIcon}>💔</Text>
                  <Text style={styles.dangerText}>Hủy kết bạn</Text>
                </TouchableOpacity>
              )}
              {conversation.members[0]?.id ? (
                <TouchableOpacity
                  style={styles.dangerRow}
                  onPress={() => {
                    const peerId = conversation.members[0].id;
                    if (conversation.isBlocked) {
                      Alert.alert(
                        'Bỏ chặn người dùng',
                        `Bạn có chắc muốn bỏ chặn "${conversation.name}"?`,
                        [
                          { text: 'Hủy', style: 'cancel' },
                          {
                            text: 'Bỏ chặn',
                            onPress: async () => {
                              try {
                                await unblockUser(peerId, conversation.id);
                              } catch (err: any) {
                                Alert.alert(
                                  'Lỗi',
                                  err?.response?.data?.message ||
                                    'Không thể bỏ chặn người dùng.',
                                );
                              }
                            },
                          },
                        ],
                      );
                    } else {
                      Alert.alert(
                        'Chặn người dùng',
                        `Chặn "${conversation.name}" sẽ tự động hủy kết bạn và ngăn gửi tin nhắn hoặc gọi điện giữa hai người. Bạn muốn tiếp tục?`,
                        [
                          { text: 'Hủy', style: 'cancel' },
                          {
                            text: 'Chặn',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await blockUser(peerId, conversation.id);
                              } catch (err: any) {
                                Alert.alert(
                                  'Lỗi',
                                  err?.response?.data?.message ||
                                    'Không thể chặn người dùng.',
                                );
                              }
                            },
                          },
                        ],
                      );
                    }
                  }}
                >
                  <Text style={styles.dangerIcon}>🚫</Text>
                  <Text style={styles.dangerText}>
                    {conversation.isBlocked
                      ? 'Bỏ chặn người dùng'
                      : 'Chặn người dùng'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {/* Rename Group Modal */}
      <Modal
        visible={renameOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameOpen(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setRenameOpen(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Đổi tên nhóm</Text>
            <TextInput
              style={styles.modalInput}
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="Nhập tên nhóm mới..."
              placeholderTextColor={Theme.colors.textMuted}
              maxLength={100}
              autoFocus
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRenameOpen(false)}
              >
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalOkBtn}
                onPress={handleConfirmRename}
                disabled={busy}
              >
                <Text style={styles.modalOkText}>Lưu</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Add Members Modal */}
      <Modal
        visible={addMembersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddMembersOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <TouchableOpacity onPress={() => setAddMembersOpen(false)}>
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Thêm thành viên</Text>
              <TouchableOpacity
                onPress={handleConfirmAddMembers}
                disabled={selectedToAdd.length === 0 || busy}
              >
                <Text
                  style={[
                    styles.sheetDoneText,
                    (selectedToAdd.length === 0 || busy) && { opacity: 0.4 },
                  ]}
                >
                  Thêm ({selectedToAdd.length})
                </Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={invitableFriends}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 360 }}
              renderItem={({ item }) => {
                const checked = selectedToAdd.includes(item.id);
                return (
                  <TouchableOpacity
                    style={styles.pickRow}
                    onPress={() =>
                      setSelectedToAdd((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((x) => x !== item.id)
                          : [...prev, item.id],
                      )
                    }
                  >
                    <View
                      style={[
                        styles.pickCheckbox,
                        checked && styles.pickCheckboxChecked,
                      ]}
                    >
                      {checked && (
                        <Text style={{ color: '#FFFFFF', fontSize: 12 }}>✓</Text>
                      )}
                    </View>
                    <Avatar
                      name={item.name}
                      uri={item.avatarUrl}
                      size={40}
                      isOnline={item.isOnline}
                    />
                    <Text style={styles.pickName}>{item.name}</Text>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <Text style={styles.emptyMeta}>
                  Tất cả bạn bè của bạn đều đã ở trong nhóm này.
                </Text>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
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
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  backFallbackText: {
    color: '#FFFFFF',
    fontWeight: '700',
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
    width: 34,
    height: 34,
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
  scroll: {
    padding: 14,
    gap: 14,
    paddingBottom: 32,
  },
  heroCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Theme.colors.surface,
    borderWidth: 1.5,
    borderColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  heroName: {
    fontSize: 18.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  renameIconBtn: {
    padding: 4,
  },
  heroSub: {
    fontSize: 13,
    color: Theme.colors.textSecondary,
    marginTop: 3,
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 18,
    gap: 20,
  },
  quickItem: {
    alignItems: 'center',
    width: 68,
  },
  quickCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Theme.colors.primaryTint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  quickCircleActive: {
    backgroundColor: Theme.colors.primarySoft,
    borderWidth: 1.5,
    borderColor: Theme.colors.primary,
  },
  quickIcon: {
    fontSize: 18,
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
    textAlign: 'center',
  },
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 10,
  },
  addSmallBtn: {
    backgroundColor: Theme.colors.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Theme.radius.pill,
  },
  addSmallBtnText: {
    color: Theme.colors.primaryDark,
    fontSize: 12.5,
    fontWeight: '700',
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mediaThumb: {
    width: 74,
    height: 74,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryTint,
  },
  emptyMeta: {
    fontSize: 13,
    color: Theme.colors.textMuted,
    paddingVertical: 6,
  },
  filesList: {
    marginTop: 12,
    gap: 8,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.primaryTint,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  fileBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fileBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  fileSize: {
    fontSize: 11.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  memberInfo: {
    flex: 1,
    marginLeft: 12,
  },
  memberName: {
    fontSize: 14.5,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  memberSub: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 1,
  },
  memberHint: {
    fontSize: 12,
    color: Theme.colors.textMuted,
    marginTop: 8,
    fontStyle: 'italic',
  },
  adminPill: {
    backgroundColor: Theme.colors.primaryTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radius.pill,
  },
  adminPillText: {
    color: Theme.colors.primaryDark,
    fontSize: 11.5,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  switchTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  switchSub: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  dangerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
  },
  dangerIcon: {
    fontSize: 18,
  },
  dangerText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: Theme.colors.danger,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 18,
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  modalInput: {
    marginTop: 14,
    backgroundColor: Theme.colors.primaryTint,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 15,
    color: Theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 16,
    gap: 10,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  modalCancelText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  modalOkBtn: {
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 10,
  },
  modalOkText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: Theme.colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 16,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetDoneText: {
    fontSize: 15,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
    gap: 12,
  },
  pickCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickCheckboxChecked: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  pickName: {
    fontSize: 15,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
});
