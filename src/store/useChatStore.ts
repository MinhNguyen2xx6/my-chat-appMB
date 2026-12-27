import { create } from 'zustand';
import * as convApi from '../services/api/conversations';
import * as friendApi from '../services/api/friends';
import * as usersApi from '../services/api/users';
import { useAuthStore } from './useAuthStore';
import { formatConversationTime } from '../utils/formatDate';
import { resolveMediaUrl } from '../utils/url';
import {
  cancelPendingChatCache,
  getCachedChatData,
  getCachedUser,
  schedulePersistChatCache,
} from '../utils/cache';
import {
  Conversation,
  Friend,
  FriendRequest,
  FriendSuggestion,
  Message,
  MessageReaction,
  MessageType,
  OfficialAccount,
  ReplyPreview,
  TimelinePost,
  TypingUser,
} from '../types';

export const CURRENT_USER_ID = 'me';

const PAGE_SIZE = 30;

const INITIAL_OAS: OfficialAccount[] = [
  {
    id: 'oa1',
    name: 'MyChat Official',
    category: 'Công nghệ',
    description: 'Cập nhật tính năng mới và mẹo sử dụng MyChat',
    verified: true,
    avatarEmoji: '💬',
    followersText: '128K quan tâm',
  },
  {
    id: 'oa2',
    name: 'Thời Tiết Việt Nam',
    category: 'Tiện ích',
    description: 'Dự báo thời tiết chính xác theo vị trí mỗi sáng',
    verified: true,
    avatarEmoji: '🌤️',
    followersText: '2.4M quan tâm',
  },
];

const createInitialTimelinePosts = (): TimelinePost[] => [
  {
    id: 'p1',
    authorId: 'u1',
    authorName: 'MyChat',
    createdAt: Date.now() - 3600000,
    content:
      'Chào mừng bạn đến với MyChat! Tính năng Nhật ký đang trong quá trình phát triển và sẽ sớm đồng bộ dữ liệu trực tuyến.',
    likes: 12,
    isLiked: false,
    commentsCount: 2,
  },
];

const makeTempId = () =>
  `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const formatLastSeenText = (isOnline: boolean, lastSeenAt?: string): string => {
  if (isOnline) {
    return 'Đang hoạt động';
  }
  if (lastSeenAt) {
    const ts = new Date(lastSeenAt).getTime();
    if (Number.isFinite(ts)) {
      return `Hoạt động ${formatConversationTime(ts)}`;
    }
  }
  return 'Hoạt động gần đây';
};

export interface SendMessagePayload {
  conversationId: string;
  clientMessageId?: string;
  type: MessageType;
  content: string;
  imageUrl?: string;
  imageType?: string;
  imageFileName?: string;
  fileUrl?: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: string;
  fileSizeBytes?: number;
  fileExt?: string;
  stickerId?: string;
  stickerPackId?: string;
  stickerUrl?: string;
  stickerEmoji?: string;
  stickerLabel?: string;
  voiceDurationSec?: number;
  locationName?: string;
  locationAddress?: string;
  replyTo?: ReplyPreview;
}

const formatFileSize = (bytes?: number): string => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const extractFileExt = (fileName?: string, mimeType?: string): string => {
  if (fileName && fileName.includes('.')) {
    const ext = fileName.split('.').pop()?.trim().toUpperCase();
    if (ext && ext.length <= 6) {
      return ext;
    }
  }
  if (mimeType && mimeType.includes('/')) {
    return mimeType.split('/').pop()?.trim().toUpperCase().slice(0, 6) || 'FILE';
  }
  return 'FILE';
};

const formatLastMessagePreview = (lastMsg: any, fallback: string): string => {
  if (!lastMsg) {
    return fallback;
  }
  if (lastMsg.text) {
    return lastMsg.text;
  }
  switch (lastMsg.type) {
    case 'image':
      return '[Hình ảnh]';
    case 'video':
      return '[Video]';
    case 'audio':
    case 'voice':
      return '[Tin nhắn thoại]';
    case 'file':
      return lastMsg.fileName ? `[Tệp] ${lastMsg.fileName}` : '[Tệp đính kèm]';
    case 'call':
      return '[Cuộc gọi]';
    case 'sticker':
      return '[Sticker]';
    case 'location':
      return '[Vị trí]';
    default:
      return fallback;
  }
};

interface ChatStoreState {
  conversations: Conversation[];
  messagesByConversation: Record<string, Message[]>;
  friends: Friend[];
  friendRequests: FriendRequest[];
  sentFriendRequests: FriendRequest[];
  friendSuggestions: FriendSuggestion[];
  officialAccounts: OfficialAccount[];
  timelinePosts: TimelinePost[];
  sentFriendPhones: string[];
  activeConversationId: string | null;
  hydratedUserId: string | null;
  syncStatus: 'idle' | 'syncing' | 'offline';
  lastSyncedAt: number | null;
  loadingConversations: boolean;
  loadingFriends: boolean;
  loadingSuggestions: boolean;
  loadingMessages: Record<string, boolean>;
  loadingMoreMessages: Record<string, boolean>;
  hasMoreMessages: Record<string, boolean>;
  nextCursorByConversation: Record<string, string | undefined>;
  typingByConversation: Record<string, TypingUser[]>;

  // Cache & đồng bộ
  hydrateFromCache: (userId: string) => void;
  syncAll: () => Promise<boolean>;

  // Data fetching
  fetchConversations: () => Promise<boolean>;
  fetchFriends: () => Promise<void>;
  fetchFriendRequests: () => Promise<void>;
  fetchSentFriendRequests: () => Promise<void>;
  fetchFriendSuggestions: () => Promise<void>;
  fetchMessages: (convId: string) => Promise<void>;
  syncMessagesDelta: (convId: string) => Promise<void>;
  loadMoreMessages: (convId: string) => Promise<void>;
  fetchConversationById: (id: string) => Promise<Conversation | null>;

  // Conversation actions
  setActiveConversationId: (id: string | null) => void;
  togglePinConversation: (id: string) => void;
  toggleMuteConversation: (id: string) => void;
  markAsRead: (id: string) => void;
  toggleReadStatus: (id: string) => void;
  deleteConversation: (id: string) => Promise<void>;
  clearConversationHistory: (id: string) => Promise<void>;
  leaveGroup: (id: string) => Promise<void>;
  toggleBlockConversation: (id: string) => void;
  blockUser: (userId: string, conversationId?: string) => Promise<void>;
  unblockUser: (userId: string, conversationId?: string) => Promise<void>;
  getOrCreateDirectConversation: (friend: Friend) => Promise<string>;

  // Group actions
  createGroup: (
    name: string,
    memberIds: string[],
    allowMemberInvite?: boolean,
  ) => Promise<Conversation | null>;
  updateGroup: (
    convId: string,
    payload: { name?: string; allowMemberInvite?: boolean },
  ) => Promise<Conversation | null>;
  updateGroupAvatar: (
    convId: string,
    imageUri: string,
    mimeType?: string,
    fileName?: string,
  ) => Promise<Conversation | null>;
  addGroupMembers: (
    convId: string,
    memberIds: string[],
  ) => Promise<Conversation | null>;
  removeGroupMember: (
    convId: string,
    userId: string,
  ) => Promise<Conversation | null>;
  updateGroupAdmin: (
    convId: string,
    userId: string,
    isAdmin: boolean,
  ) => Promise<Conversation | null>;
  upsertConversationFromSocket: (backendConv: any) => void;
  removeConversationFromSocket: (convId: string) => void;

  // Messaging actions
  sendMessage: (payload: SendMessagePayload) => Promise<void>;
  retryMessage: (conversationId: string, messageId: string) => Promise<void>;
  editMessage: (
    conversationId: string,
    messageId: string,
    text: string,
  ) => Promise<void>;
  recallMessage: (conversationId: string, messageId: string) => Promise<void>;
  toggleMessageReaction: (
    conversationId: string,
    messageId: string,
    emoji: string,
  ) => Promise<void>;
  searchMessages: (conversationId: string, query: string) => Promise<Message[]>;
  handleIncomingMessage: (conversationId: string, backendMsg: any) => void;
  handleTypingEvent: (
    conversationId: string,
    userId: string,
    isTyping: boolean,
    displayName?: string,
  ) => void;
  handleMessageSeen: (
    conversationId: string,
    userId?: string,
  ) => void;
  handleMessageUpdated: (conversationId: string, backendMsg: any) => void;
  handleMessageRecalled: (conversationId: string, messageId: string) => void;
  handleMessageReaction: (
    conversationId: string,
    messageId: string,
    reactions: any,
  ) => void;
  handlePresenceUpdate: (
    userId: string,
    isOnline: boolean,
    lastSeenAt?: string,
  ) => void;

  // Friends actions
  acceptFriendRequest: (requestId: string) => Promise<void>;
  declineFriendRequest: (requestId: string) => Promise<void>;
  cancelFriendRequest: (requestId: string) => Promise<void>;
  sendFriendRequestByPhone: (userIdOrUsername: string) => Promise<void>;
  sendFriendRequestById: (userId: string) => Promise<any>;
  removeFriend: (friendshipId: string) => Promise<void>;

  // Timeline actions (local preview - đang phát triển)
  toggleLikePost: (postId: string) => void;
  addTimelinePost: (content: string, authorName: string) => void;

  // Reset store (khi logout)
  reset: () => void;
}

const resolveMutedState = (c: any, existing?: Conversation): boolean => {
  if (c.mutedUntil !== undefined) {
    if (!c.mutedUntil) {
      return false;
    }
    const ts = new Date(c.mutedUntil).getTime();
    return Number.isFinite(ts) && ts > Date.now();
  }
  if (typeof c.isMuted === 'boolean') {
    return c.isMuted;
  }
  return existing?.isMuted ?? false;
};

const normalizeReactions = (raw: any): MessageReaction[] => {
  if (!raw) {
    return [];
  }
  if (Array.isArray(raw)) {
    const map = new Map<string, Set<string>>();
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const emoji = String(item.emoji || '');
      if (!emoji) continue;
      const set = map.get(emoji) ?? new Set<string>();
      if (Array.isArray(item.userIds)) {
        for (const uid of item.userIds) {
          if (uid) set.add(String(uid?._id || uid));
        }
      } else if (Array.isArray(item.users)) {
        for (const uid of item.users) {
          if (uid) set.add(String(uid?._id || uid));
        }
      } else if (item.userId || item.user) {
        const uid = item.userId?._id || item.userId || item.user?._id || item.user;
        if (uid) set.add(String(uid));
      }
      if (set.size > 0) {
        map.set(emoji, set);
      }
    }
    return Array.from(map.entries()).map(([emoji, users]) => ({
      emoji,
      userIds: Array.from(users),
    }));
  }
  if (typeof raw === 'object') {
    return Object.entries(raw)
      .map(([emoji, users]) => ({
        emoji,
        userIds: Array.isArray(users)
          ? users.map((u: any) => String(u?._id || u)).filter(Boolean)
          : [],
      }))
      .filter((r) => r.userIds.length > 0);
  }
  return [];
};

const mapReplyPreview = (raw: any): ReplyPreview | undefined => {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const id = String(raw._id || raw.id || '');
  if (!id) {
    return undefined;
  }
  const senderName =
    raw.senderInfo?.displayName ||
    raw.senderInfo?.username ||
    raw.sender?.displayName ||
    raw.sender?.username ||
    raw.senderName ||
    '';
  const isRecalled = Boolean(raw.isRecalled || raw.recalled || raw.recalledAt);
  const content = isRecalled
    ? 'Tin nhắn đã được thu hồi'
    : raw.text ||
      raw.content ||
      (raw.type === 'image'
        ? '[Hình ảnh]'
        : raw.type === 'video'
          ? '[Video]'
          : raw.type === 'file'
            ? '[Tệp đính kèm]'
            : '[Tin nhắn]');
  return {
    id,
    senderName,
    content,
    type: raw.type,
  };
};

const mapBackendConversation = (
  c: any,
  existing?: Conversation,
): Conversation => {
  const convId = String(c._id);
  const isGroup = c.type === 'group' || Boolean(c.isGroup);
  const serverUnread =
    typeof c.unreadCount === 'number' ? c.unreadCount : undefined;

  if (isGroup) {
    const groupInfo = c.group || {};
    const createdBy = groupInfo.createdBy ? String(groupInfo.createdBy) : undefined;
    const admins: string[] = Array.isArray(groupInfo.admins)
      ? groupInfo.admins.map((a: any) => String(a))
      : [];
    const adminSet = new Set(admins);

    const rawParticipants = Array.isArray(c.participants) ? c.participants : [];
    const members = rawParticipants.map((u: any) => {
      const uid = String(u._id || u.id);
      const online = Boolean(u.online);
      const role: 'owner' | 'admin' | 'member' =
        createdBy && uid === createdBy
          ? 'owner'
          : adminSet.has(uid)
            ? 'admin'
            : 'member';
      return {
        id: uid,
        name: u.displayName || u.username || 'Thành viên',
        avatarUrl: resolveMediaUrl(u.avatarUrl),
        isOnline: online,
        lastActiveText: formatLastSeenText(online, u.lastSeenAt),
        role,
        phone: u.username || '',
      };
    });

    const anyOnline = members.some((m: any) => m.isOnline);
    const groupAvatarUrl = resolveMediaUrl(groupInfo.avatarUrl);

    return {
      id: convId,
      name: groupInfo.name || existing?.name || 'Nhóm MyChat',
      isGroup: true,
      avatarUrl: groupAvatarUrl ?? existing?.avatarUrl,
      members,
      createdBy,
      admins,
      allowMemberInvite: Boolean(groupInfo.allowMemberInvite),
      lastMessageText: formatLastMessagePreview(
        c.lastMessage,
        existing?.lastMessageText || 'Chưa có tin nhắn',
      ),
      lastMessageSender: c.lastMessage?.sender ?? existing?.lastMessageSender,
      lastMessageTime: c.lastMessage?.createdAt
        ? new Date(c.lastMessage.createdAt).getTime()
        : c.updatedAt
          ? new Date(c.updatedAt).getTime()
          : existing?.lastMessageTime ?? Date.now(),
      unreadCount: serverUnread ?? existing?.unreadCount ?? 0,
      isPinned:
        typeof c.isPinned === 'boolean'
          ? c.isPinned
          : existing?.isPinned ?? false,
      isMuted: resolveMutedState(c, existing),
      isBlocked: existing?.isBlocked,
      isOnline: anyOnline,
      lastActiveText: `${members.length} thành viên`,
    };
  }

  const p = c.participant || {};
  const avatarUrl = resolveMediaUrl(p.avatarUrl);
  const isOnline = Boolean(p.online);
  const lastActiveText = formatLastSeenText(isOnline, p.lastSeenAt);

  return {
    id: convId,
    name: p.displayName || p.username || 'Người dùng MyChat',
    isGroup: false,
    avatarUrl,
    members: [
      {
        id: String(p._id),
        name: p.displayName || p.username || 'Người dùng',
        avatarUrl,
        isOnline,
        lastActiveText,
      },
    ],
    lastMessageText: formatLastMessagePreview(
      c.lastMessage,
      existing?.lastMessageText || 'Bắt đầu cuộc trò chuyện',
    ),
    lastMessageSender: c.lastMessage?.sender ?? existing?.lastMessageSender,
    lastMessageTime: c.lastMessage?.createdAt
      ? new Date(c.lastMessage.createdAt).getTime()
      : c.updatedAt
        ? new Date(c.updatedAt).getTime()
        : existing?.lastMessageTime ?? Date.now(),
    unreadCount: serverUnread ?? existing?.unreadCount ?? 0,
    isPinned:
      typeof c.isPinned === 'boolean'
        ? c.isPinned
        : existing?.isPinned ?? false,
    isMuted: resolveMutedState(c, existing),
    isBlocked: existing?.isBlocked,
    isOnline,
    lastActiveText,
  };
};

const mapBackendMessage = (m: any, currentUserId?: string): Message => {
  const senderId = String(m.sender?._id || m.sender);
  const isMe = currentUserId ? senderId === String(currentUserId) : false;
  const att = m.attachment || {};
  const attUrl = resolveMediaUrl(att.url);
  const imageUrl = resolveMediaUrl(m.imageUrl) ?? (m.type === 'image' ? attUrl : undefined);
  const senderName = isMe
    ? 'Bạn'
    : m.senderInfo?.displayName ||
      m.senderInfo?.username ||
      m.sender?.displayName ||
      m.sender?.username ||
      '';

  let mappedType: MessageType = 'text';
  if (
    [
      'text',
      'image',
      'video',
      'audio',
      'file',
      'sticker',
      'location',
      'call',
      'system',
    ].includes(m.type)
  ) {
    mappedType = m.type === 'audio' ? 'voice' : (m.type as MessageType);
  }

  const isRecalled = Boolean(m.isRecalled || m.recalled || m.recalledAt);
  let content = isRecalled ? 'Tin nhắn đã được thu hồi' : m.text || '';
  if (!content) {
    if (mappedType === 'image') content = '[Hình ảnh]';
    else if (mappedType === 'video') content = att.fileName || '[Video]';
    else if (mappedType === 'voice') content = '[Tin nhắn thoại]';
    else if (mappedType === 'file') content = att.fileName || '[Tệp đính kèm]';
    else if (mappedType === 'call') content = '[Cuộc gọi]';
  }

  const hasSeenByOther =
    Array.isArray(m.seenBy) &&
    m.seenBy.some((u: any) => String(u?._id || u) !== senderId);
  const mappedStatus: Message['status'] =
    m.status === 'sending' ||
    m.status === 'sent' ||
    m.status === 'seen' ||
    m.status === 'failed'
      ? m.status
      : isMe
        ? hasSeenByOther
          ? 'seen'
          : 'sent'
        : 'seen';

  return {
    id: String(m._id),
    clientMessageId: m.clientMessageId ? String(m.clientMessageId) : undefined,
    conversationId: String(m.conversation),
    senderId,
    senderName,
    type: isRecalled ? 'text' : mappedType,
    content,
    imageUrl: isRecalled ? undefined : imageUrl,
    fileUrl: isRecalled ? undefined : attUrl,
    fileKey: isRecalled ? undefined : att.key,
    mimeType: isRecalled ? undefined : att.mimeType,
    fileName: isRecalled ? undefined : att.fileName,
    fileSize: isRecalled ? undefined : formatFileSize(att.size),
    fileSizeBytes: isRecalled ? undefined : att.size,
    fileExt: isRecalled ? undefined : extractFileExt(att.fileName, att.mimeType),
    voiceDurationSec: isRecalled ? undefined : att.duration,
    stickerId: isRecalled ? undefined : m.sticker?.id || m.stickerId,
    stickerPackId: isRecalled ? undefined : m.sticker?.packId || m.stickerPackId,
    stickerUrl: isRecalled
      ? undefined
      : resolveMediaUrl(m.sticker?.url || m.stickerUrl),
    stickerEmoji: isRecalled ? undefined : m.sticker?.emoji || m.stickerEmoji,
    stickerLabel: isRecalled ? undefined : m.sticker?.label || m.stickerLabel,
    locationName: isRecalled ? undefined : m.location?.name || m.locationName,
    locationAddress: isRecalled
      ? undefined
      : m.location?.address || m.locationAddress,
    editedAt: m.editedAt ? new Date(m.editedAt).getTime() : undefined,
    isRecalled,
    reactions: normalizeReactions(m.reactions),
    replyTo: mapReplyPreview(m.replyTo),
    callInfo: m.callInfo
      ? {
          callId: m.callInfo.callId ? String(m.callInfo.callId) : undefined,
          mediaType: m.callInfo.mediaType,
          status: m.callInfo.status,
          durationSec: m.callInfo.durationSec ?? 0,
        }
      : undefined,
    createdAt: m.createdAt ? new Date(m.createdAt).getTime() : Date.now(),
    status: mappedStatus,
  };
};

const mapBackendFriend = (f: any): Friend => {
  const u = f.user || {};
  const avatarUrl = resolveMediaUrl(u.avatarUrl);
  const isOnline = Boolean(u.online);

  return {
    id: String(u._id),
    friendshipId: String(f.friendshipId),
    name: u.displayName || u.username || 'Bạn bè',
    phone: u.username || '',
    avatarUrl,
    isOnline,
    lastActiveText: formatLastSeenText(isOnline, u.lastSeenAt),
    bio: u.username ? `@${u.username}` : undefined,
  };
};

const mapBackendRequest = (r: any): FriendRequest => {
  const u = r.user || r.recipient || r.to || r.receiver || {};
  const avatarUrl = resolveMediaUrl(u.avatarUrl);

  return {
    id: String(r._id || r.id),
    userId: String(u._id || u.id || ''),
    name: u.displayName || u.username || 'Người dùng',
    phone: u.username || '',
    avatarUrl,
    message: `Lời mời kết bạn từ @${u.username || 'bạn bè'}`,
    createdAt: r.createdAt ? new Date(r.createdAt).getTime() : Date.now(),
    mutualFriends:
      typeof r.mutualFriends === 'number'
        ? r.mutualFriends
        : typeof r.mutualCount === 'number'
          ? r.mutualCount
          : 0,
  };
};

const mapBackendSuggestion = (s: any): FriendSuggestion => {
  const u = s.user || s;
  const mutual =
    typeof s.mutualFriendsCount === 'number'
      ? s.mutualFriendsCount
      : typeof s.mutualCount === 'number'
        ? s.mutualCount
        : typeof s.mutualFriends === 'number'
          ? s.mutualFriends
          : 0;

  return {
    id: String(u._id || u.id || ''),
    name: u.displayName || u.username || 'Người dùng MyChat',
    username: u.username || '',
    avatarUrl: resolveMediaUrl(u.avatarUrl),
    mutualFriendsCount: mutual,
  };
};

let syncAllPromise: Promise<boolean> | null = null;
const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
const initialCachedUser = getCachedUser();
const initialChatCache = initialCachedUser
  ? getCachedChatData(initialCachedUser._id)
  : null;

export const useChatStore = create<ChatStoreState>((set, get) => ({
  conversations: initialChatCache?.conversations ?? [],
  messagesByConversation: initialChatCache?.messagesByConversation ?? {},
  friends: initialChatCache?.friends ?? [],
  friendRequests: initialChatCache?.friendRequests ?? [],
  sentFriendRequests: [],
  friendSuggestions: [],
  officialAccounts: INITIAL_OAS,
  timelinePosts: createInitialTimelinePosts(),
  sentFriendPhones: [],
  activeConversationId: null,
  hydratedUserId: initialCachedUser?._id ?? null,
  syncStatus: 'idle',
  lastSyncedAt: initialChatCache?.updatedAt || null,
  loadingConversations: false,
  loadingFriends: false,
  loadingSuggestions: false,
  loadingMessages: {},
  loadingMoreMessages: {},
  hasMoreMessages: initialChatCache?.hasMoreMessages ?? {},
  nextCursorByConversation: initialChatCache?.nextCursorByConversation ?? {},
  typingByConversation: {},

  setActiveConversationId: (id) => set({ activeConversationId: id }),

  hydrateFromCache: (userId: string) => {
    if (!userId || get().hydratedUserId === userId) {
      return;
    }
    const cached = getCachedChatData(userId);
    if (cached) {
      set({
        hydratedUserId: userId,
        conversations: cached.conversations,
        messagesByConversation: cached.messagesByConversation,
        friends: cached.friends,
        friendRequests: cached.friendRequests,
        hasMoreMessages: cached.hasMoreMessages,
        nextCursorByConversation: cached.nextCursorByConversation,
        lastSyncedAt: cached.updatedAt || null,
      });
    } else {
      set({ hydratedUserId: userId });
    }
  },

  syncAll: async () => {
    if (syncAllPromise) {
      return syncAllPromise;
    }

    syncAllPromise = (async () => {
      const authState = useAuthStore.getState();
      if (!authState.user) {
        return false;
      }

      set({ syncStatus: 'syncing' });

      if (!authState.isSessionReady) {
        const sessionOk = await authState.syncSession();
        if (!sessionOk) {
          set({ syncStatus: 'offline' });
          return false;
        }
      }

      const activeId = get().activeConversationId;
      const hasCachedActiveMsgs =
        Boolean(activeId) &&
        (get().messagesByConversation[activeId!]?.length ?? 0) > 0;
      const [convOk] = await Promise.all([
        get().fetchConversations(),
        get().fetchFriends(),
        get().fetchFriendRequests(),
        activeId
          ? hasCachedActiveMsgs
            ? get().syncMessagesDelta(activeId)
            : get().fetchMessages(activeId)
          : Promise.resolve(),
      ]);

      if (convOk) {
        set({ syncStatus: 'idle', lastSyncedAt: Date.now() });
        useAuthStore.setState({ isOffline: false });
        return true;
      }

      set({ syncStatus: 'offline' });
      useAuthStore.setState({ isOffline: true });
      return false;
    })().finally(() => {
      syncAllPromise = null;
    });

    return syncAllPromise;
  },

  fetchConversations: async () => {
    const authState = useAuthStore.getState();
    if (!authState.isSessionReady) {
      const sessionOk = await authState.syncSession();
      if (!sessionOk) {
        set({ syncStatus: 'offline' });
        return false;
      }
    }

    try {
      set({ loadingConversations: true });
      const { data } = await convApi.getConversations();
      if (Array.isArray(data.conversations)) {
        set((state) => {
          const existingMap = new Map(
            state.conversations.map((c) => [c.id, c]),
          );
          const serverConvs: Conversation[] = data.conversations.map((c: any) =>
            mapBackendConversation(c, existingMap.get(String(c._id))),
          );
          const serverIds = new Set(serverConvs.map((c) => c.id));
          // Giữ lại các cuộc hội thoại vừa mở chưa có tin nhắn trên server
          const pendingConvs = state.conversations.filter(
            (c) =>
              !serverIds.has(c.id) &&
              (!c.lastMessageText ||
                c.lastMessageText === 'Bắt đầu cuộc trò chuyện' ||
                c.lastMessageText === ''),
          );
          return {
            conversations: [...serverConvs, ...pendingConvs],
            syncStatus: 'idle',
            lastSyncedAt: Date.now(),
          };
        });
        useAuthStore.setState({ isOffline: false });
      }
      return true;
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchConversations:', err);
      }
      set({ syncStatus: 'offline' });
      useAuthStore.setState({ isOffline: true });
      return false;
    } finally {
      set({ loadingConversations: false });
    }
  },

  fetchConversationById: async (id: string) => {
    try {
      const { data } = await convApi.getConversationById(id);
      if (data?.conversation) {
        const existing = get().conversations.find((c) => c.id === id);
        const mapped = mapBackendConversation(data.conversation, existing);
        set((s) => ({
          conversations: s.conversations.some((c) => c.id === id)
            ? s.conversations.map((c) => (c.id === id ? mapped : c))
            : [mapped, ...s.conversations],
        }));
        return mapped;
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchConversationById:', err);
      }
    }
    return null;
  },

  fetchFriends: async () => {
    try {
      set({ loadingFriends: true });
      const { data } = await friendApi.getFriends();
      if (Array.isArray(data.friends)) {
        const friends = data.friends.map(mapBackendFriend);
        set({ friends });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchFriends:', err);
      }
    } finally {
      set({ loadingFriends: false });
    }
  },

  fetchFriendRequests: async () => {
    try {
      const { data } = await friendApi.getFriendRequests();
      if (Array.isArray(data.requests)) {
        const friendRequests = data.requests.map(mapBackendRequest);
        set({ friendRequests });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchFriendRequests:', err);
      }
    }
  },

  fetchSentFriendRequests: async () => {
    try {
      const { data } = await friendApi.getSentFriendRequests();
      const raw = Array.isArray(data?.requests)
        ? data.requests
        : Array.isArray(data?.sentRequests)
          ? data.sentRequests
          : Array.isArray(data)
            ? data
            : [];
      const sentFriendRequests = raw.map(mapBackendRequest);
      set({
        sentFriendRequests,
        sentFriendPhones: sentFriendRequests
          .map((r: FriendRequest) => r.userId)
          .filter(Boolean),
      });
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchSentFriendRequests:', err);
      }
    }
  },

  fetchFriendSuggestions: async () => {
    try {
      set({ loadingSuggestions: true });
      const { data } = await friendApi.getFriendSuggestions();
      const raw = Array.isArray(data?.suggestions)
        ? data.suggestions
        : Array.isArray(data?.users)
          ? data.users
          : Array.isArray(data)
            ? data
            : [];
      const friendSuggestions = raw
        .map(mapBackendSuggestion)
        .filter((item: FriendSuggestion) => Boolean(item.id))
        .sort(
          (a: FriendSuggestion, b: FriendSuggestion) =>
            b.mutualFriendsCount - a.mutualFriendsCount,
        );
      set({ friendSuggestions });
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchFriendSuggestions:', err);
      }
    } finally {
      set({ loadingSuggestions: false });
    }
  },

  fetchMessages: async (convId: string) => {
    try {
      set((s) => ({
        loadingMessages: { ...s.loadingMessages, [convId]: true },
      }));
      const { data } = await convApi.getMessages(convId, undefined, PAGE_SIZE);
      if (Array.isArray(data.messages)) {
        const myId = useAuthStore.getState().user?._id;
        // Backend trả về mảng sắp xếp mới nhất trước (desc), đảo lại để hiển thị từ cũ đến mới
        const rawMsgs = [...data.messages].reverse();
        const mapped = rawMsgs.map((m) => mapBackendMessage(m, myId));
        const uniqueMessages = Array.from(
          new Map(mapped.map((m) => [m.id, m])).values(),
        );
        const hasMore =
          typeof data.hasMore === 'boolean'
            ? data.hasMore
            : data.messages.length >= PAGE_SIZE;
        const nextCursor =
          data.nextCursor ??
          (rawMsgs[0]?._id ? String(rawMsgs[0]._id) : undefined);

        set((s) => {
          // Giữ lại các tin nhắn tạm đang gửi (sending) hoặc lỗi (failed) chưa có trên server
          const serverIdSet = new Set(uniqueMessages.map((m) => m.id));
          const serverClientIdSet = new Set(
            uniqueMessages
              .map((m) => m.clientMessageId)
              .filter((cid): cid is string => Boolean(cid)),
          );
          const pendingLocal = (s.messagesByConversation[convId] ?? []).filter(
            (m) =>
              (m.status === 'failed' || m.status === 'sending') &&
              !serverIdSet.has(m.id) &&
              !(m.clientMessageId && serverClientIdSet.has(m.clientMessageId)),
          );
          return {
            messagesByConversation: {
              ...s.messagesByConversation,
              [convId]: [...uniqueMessages, ...pendingLocal],
            },
            hasMoreMessages: {
              ...s.hasMoreMessages,
              [convId]: hasMore,
            },
            nextCursorByConversation: {
              ...s.nextCursorByConversation,
              [convId]: nextCursor,
            },
          };
        });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi fetchMessages:', err);
      }
    } finally {
      set((s) => ({
        loadingMessages: { ...s.loadingMessages, [convId]: false },
      }));
    }
  },

  syncMessagesDelta: async (convId: string) => {
    const existingList = get().messagesByConversation[convId] ?? [];
    // Tìm tin nhắn thật (không phải temp_) mới nhất làm mốc delta sync
    let lastRealId: string | undefined;
    for (let i = existingList.length - 1; i >= 0; i--) {
      if (!existingList[i].id.startsWith('temp_')) {
        lastRealId = existingList[i].id;
        break;
      }
    }
    if (!lastRealId) {
      await get().fetchMessages(convId);
      return;
    }

    try {
      const { data } = await convApi.getMessagesAfter(convId, lastRealId, 50);
      if (!Array.isArray(data?.messages)) {
        await get().fetchMessages(convId);
        return;
      }
      // Nếu mất mạng quá lâu (>50 tin hoặc server báo hasGap) -> tải mới trang gần nhất tránh hổng tin
      if (data.hasGap || data.messages.length >= 50) {
        await get().fetchMessages(convId);
        return;
      }
      if (data.messages.length === 0) {
        return;
      }

      const myId = useAuthStore.getState().user?._id;
      const mappedDelta = data.messages
        .map((m: any) => mapBackendMessage(m, myId))
        .sort((a: Message, b: Message) => a.createdAt - b.createdAt);

      set((s) => {
        const current = s.messagesByConversation[convId] ?? [];
        const byId = new Map<string, Message>();
        const clientIds = new Set<string>();
        for (const m of current) {
          byId.set(m.id, m);
          if (m.clientMessageId && !m.id.startsWith('temp_')) {
            clientIds.add(m.clientMessageId);
          }
        }
        for (const m of mappedDelta) {
          if (m.clientMessageId && clientIds.has(m.clientMessageId) && !byId.has(m.id)) {
            continue;
          }
          // Gỡ tin temp_ tương ứng nếu trùng clientMessageId
          if (m.clientMessageId) {
            for (const [k, v] of byId.entries()) {
              if (k.startsWith('temp_') && v.clientMessageId === m.clientMessageId) {
                byId.delete(k);
              }
            }
          }
          byId.set(m.id, m);
        }
        const merged = Array.from(byId.values()).sort(
          (a, b) => a.createdAt - b.createdAt,
        );
        return {
          messagesByConversation: {
            ...s.messagesByConversation,
            [convId]: merged,
          },
        };
      });
    } catch {
      // Fallback sang fetchMessages chuẩn nếu backend chưa bật ?after= hoặc lỗi tạm thời
      await get().fetchMessages(convId);
    }
  },

  loadMoreMessages: async (convId: string) => {
    const state = get();
    if (
      state.loadingMoreMessages[convId] ||
      state.loadingMessages[convId] ||
      state.hasMoreMessages[convId] === false
    ) {
      return;
    }

    const currentList = state.messagesByConversation[convId] ?? [];
    const oldestRealMsg = currentList.find((m) => !m.id.startsWith('temp_'));
    const cursor = state.nextCursorByConversation[convId] ?? oldestRealMsg?.id;
    if (!cursor) {
      set((s) => ({
        hasMoreMessages: { ...s.hasMoreMessages, [convId]: false },
      }));
      return;
    }

    try {
      set((s) => ({
        loadingMoreMessages: { ...s.loadingMoreMessages, [convId]: true },
      }));
      const { data } = await convApi.getMessages(convId, cursor, PAGE_SIZE);
      if (Array.isArray(data.messages)) {
        const myId = useAuthStore.getState().user?._id;
        const rawMsgs = [...data.messages].reverse();
        const olderMapped = rawMsgs.map((m) => mapBackendMessage(m, myId));
        const hasMore =
          typeof data.hasMore === 'boolean'
            ? data.hasMore
            : data.messages.length >= PAGE_SIZE;
        const nextCursor =
          data.nextCursor ??
          (rawMsgs[0]?._id ? String(rawMsgs[0]._id) : undefined);

        set((s) => {
          const existing = s.messagesByConversation[convId] ?? [];
          const mergedMap = new Map<string, Message>();
          for (const m of olderMapped) {
            mergedMap.set(m.id, m);
          }
          for (const m of existing) {
            mergedMap.set(m.id, m);
          }
          return {
            messagesByConversation: {
              ...s.messagesByConversation,
              [convId]: Array.from(mergedMap.values()),
            },
            hasMoreMessages: {
              ...s.hasMoreMessages,
              [convId]: hasMore && olderMapped.length > 0,
            },
            nextCursorByConversation: {
              ...s.nextCursorByConversation,
              [convId]: nextCursor,
            },
          };
        });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi loadMoreMessages:', err);
      }
      set((s) => ({
        hasMoreMessages: { ...s.hasMoreMessages, [convId]: false },
      }));
    } finally {
      set((s) => ({
        loadingMoreMessages: { ...s.loadingMoreMessages, [convId]: false },
      }));
    }
  },

  togglePinConversation: (id) => {
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    const nextPinned = !target.isPinned;
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, isPinned: nextPinned } : c,
      ),
    }));
    if (useAuthStore.getState().isSessionReady) {
      convApi
        .updateConversationPreferences(id, { isPinned: nextPinned })
        .catch((err) => {
          if (__DEV__) {
            console.warn('Lỗi đồng bộ ghim hội thoại:', err);
          }
        });
    }
  },

  toggleMuteConversation: (id) => {
    const target = get().conversations.find((c) => c.id === id);
    if (!target) return;
    const nextMuted = !target.isMuted;
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, isMuted: nextMuted } : c,
      ),
    }));
    if (useAuthStore.getState().isSessionReady) {
      const mutedUntil = nextMuted
        ? new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000).toISOString()
        : null;
      convApi
        .updateConversationPreferences(id, { mutedUntil })
        .catch((err) => {
          if (__DEV__) {
            console.warn('Lỗi đồng bộ tắt thông báo:', err);
          }
        });
    }
  },

  markAsRead: (id) => {
    const target = get().conversations.find((c) => c.id === id);
    if (target && target.unreadCount > 0) {
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === id ? { ...c, unreadCount: 0 } : c,
        ),
      }));
    }
    if (useAuthStore.getState().isSessionReady) {
      convApi.markConversationAsRead(id).catch((err) => {
        if (__DEV__) {
          console.warn('Lỗi markConversationAsRead:', err);
        }
      });
    }
  },

  toggleReadStatus: (id) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id
          ? { ...c, unreadCount: c.unreadCount > 0 ? 0 : 1 }
          : c,
      ),
    })),

  deleteConversation: async (id) => {
    // Chỉ xóa ở UI sau khi API xóa thành công trên server
    await convApi.deleteConversation(id);
    set((state) => {
      const nextMessages = { ...state.messagesByConversation };
      delete nextMessages[id];
      return {
        conversations: state.conversations.filter((c) => c.id !== id),
        messagesByConversation: nextMessages,
      };
    });
  },

  clearConversationHistory: async (id) => {
    // Chỉ xóa lịch sử ở UI sau khi API xóa thành công trên server
    await convApi.clearMessages(id);
    set((state) => ({
      messagesByConversation: {
        ...state.messagesByConversation,
        [id]: [],
      },
      hasMoreMessages: {
        ...state.hasMoreMessages,
        [id]: false,
      },
      conversations: state.conversations.map((c) =>
        c.id === id
          ? { ...c, lastMessageText: 'Chưa có tin nhắn', unreadCount: 0 }
          : c,
      ),
    }));
  },

  leaveGroup: async (id) => {
    await convApi.leaveGroup(id);
    set((state) => {
      const nextMessages = { ...state.messagesByConversation };
      delete nextMessages[id];
      return {
        conversations: state.conversations.filter((c) => c.id !== id),
        messagesByConversation: nextMessages,
      };
    });
  },

  createGroup: async (name, memberIds, allowMemberInvite = false) => {
    const { data } = await convApi.createGroup({
      name,
      memberIds,
      allowMemberInvite,
    });
    if (data?.conversation) {
      const mapped = mapBackendConversation(data.conversation);
      set((s) => ({
        conversations: s.conversations.some((c) => c.id === mapped.id)
          ? s.conversations.map((c) => (c.id === mapped.id ? mapped : c))
          : [mapped, ...s.conversations],
      }));
      return mapped;
    }
    return null;
  },

  updateGroup: async (convId, payload) => {
    const { data } = await convApi.updateGroup(convId, payload);
    if (data?.conversation) {
      const existing = get().conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(data.conversation, existing);
      set((s) => ({
        conversations: s.conversations.map((c) => (c.id === convId ? mapped : c)),
      }));
      return mapped;
    }
    return null;
  },

  updateGroupAvatar: async (convId, imageUri, mimeType, fileName) => {
    const formData = new FormData();
    formData.append('image', {
      uri: imageUri,
      type: mimeType || 'image/jpeg',
      name: fileName || `group_${Date.now()}.jpg`,
    } as any);
    const { data } = await convApi.updateGroupAvatar(convId, formData);
    if (data?.conversation) {
      const existing = get().conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(data.conversation, existing);
      set((s) => ({
        conversations: s.conversations.map((c) => (c.id === convId ? mapped : c)),
      }));
      return mapped;
    }
    return null;
  },

  addGroupMembers: async (convId, memberIds) => {
    const { data } = await convApi.addGroupMembers(convId, memberIds);
    if (data?.conversation) {
      const existing = get().conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(data.conversation, existing);
      set((s) => ({
        conversations: s.conversations.map((c) => (c.id === convId ? mapped : c)),
      }));
      return mapped;
    }
    return null;
  },

  removeGroupMember: async (convId, userId) => {
    const { data } = await convApi.removeGroupMember(convId, userId);
    if (data?.conversation) {
      const existing = get().conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(data.conversation, existing);
      set((s) => ({
        conversations: s.conversations.map((c) => (c.id === convId ? mapped : c)),
      }));
      return mapped;
    }
    return null;
  },

  updateGroupAdmin: async (convId, userId, isAdmin) => {
    const { data } = await convApi.updateGroupAdmin(convId, userId, isAdmin);
    if (data?.conversation) {
      const existing = get().conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(data.conversation, existing);
      set((s) => ({
        conversations: s.conversations.map((c) => (c.id === convId ? mapped : c)),
      }));
      return mapped;
    }
    return null;
  },

  upsertConversationFromSocket: (backendConv) => {
    if (!backendConv?._id) {
      return;
    }
    const convId = String(backendConv._id);
    set((s) => {
      const existing = s.conversations.find((c) => c.id === convId);
      const mapped = mapBackendConversation(backendConv, existing);
      return {
        conversations: existing
          ? s.conversations.map((c) => (c.id === convId ? mapped : c))
          : [mapped, ...s.conversations],
      };
    });
  },

  removeConversationFromSocket: (convId) => {
    set((s) => {
      const nextMessages = { ...s.messagesByConversation };
      delete nextMessages[convId];
      return {
        conversations: s.conversations.filter((c) => c.id !== convId),
        messagesByConversation: nextMessages,
      };
    });
  },

  toggleBlockConversation: (id) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === id ? { ...c, isBlocked: !c.isBlocked } : c,
      ),
    })),

  blockUser: async (userId: string, conversationId?: string) => {
    await usersApi.blockUser(userId);
    set((state) => ({
      // Backend tự hủy kết bạn khi chặn -> cập nhật danh sách bạn bè & hội thoại
      friends: state.friends.filter((f) => f.id !== userId),
      conversations: state.conversations.map((c) => {
        const matches =
          (conversationId && c.id === conversationId) ||
          (!c.isGroup && c.members.some((m) => m.id === userId));
        return matches ? { ...c, isBlocked: true } : c;
      }),
    }));
  },

  unblockUser: async (userId: string, conversationId?: string) => {
    await usersApi.unblockUser(userId);
    set((state) => ({
      conversations: state.conversations.map((c) => {
        const matches =
          (conversationId && c.id === conversationId) ||
          (!c.isGroup && c.members.some((m) => m.id === userId));
        return matches ? { ...c, isBlocked: false } : c;
      }),
    }));
  },

  getOrCreateDirectConversation: async (friend) => {
    try {
      const { data } = await convApi.openConversation(friend.id);
      const conv = data.conversation;
      if (conv?._id) {
        const convId = String(conv._id);
        const p = conv.participant || {};
        const participantAvatar =
          resolveMediaUrl(p.avatarUrl) ?? friend.avatarUrl;
        const participantOnline =
          typeof p.online === 'boolean' ? p.online : friend.isOnline;
        const participantLastActive = formatLastSeenText(
          participantOnline,
          p.lastSeenAt,
        );
        const participantName = p.displayName || p.username || friend.name;

        set((s) => {
          const existing = s.conversations.find((c) => c.id === convId);
          if (existing) {
            // Không ghi đè lastMessageText / unreadCount / isPinned / isMuted của hội thoại đã có
            return {
              conversations: s.conversations.map((c) =>
                c.id === convId
                  ? {
                      ...c,
                      name: participantName,
                      avatarUrl: participantAvatar,
                      isOnline: participantOnline,
                      lastActiveText: participantLastActive,
                      members: [
                        {
                          id: friend.id,
                          name: participantName,
                          avatarUrl: participantAvatar,
                          isOnline: participantOnline,
                          lastActiveText: participantLastActive,
                        },
                      ],
                    }
                  : c,
              ),
            };
          }

          const newConv: Conversation = {
            id: convId,
            name: participantName,
            isGroup: false,
            avatarUrl: participantAvatar,
            members: [
              {
                id: friend.id,
                name: participantName,
                avatarUrl: participantAvatar,
                isOnline: participantOnline,
                lastActiveText: participantLastActive,
              },
            ],
            lastMessageText:
              conv.lastMessage?.text ||
              (conv.lastMessage?.type === 'image' ? '[Hình ảnh]' : ''),
            lastMessageSender: conv.lastMessage?.sender,
            lastMessageTime: conv.lastMessage?.createdAt
              ? new Date(conv.lastMessage.createdAt).getTime()
              : Date.now(),
            unreadCount: 0,
            isPinned: false,
            isMuted: false,
            isOnline: participantOnline,
            lastActiveText: participantLastActive,
          };

          return {
            conversations: [newConv, ...s.conversations],
          };
        });
        return convId;
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi getOrCreateDirectConversation:', err);
      }
    }
    return '';
  },

  sendMessage: async (payload) => {
    const supported: MessageType[] = [
      'text',
      'image',
      'file',
      'video',
      'audio',
      'voice',
      'sticker',
      'location',
    ];
    if (!supported.includes(payload.type)) {
      return;
    }

    const myId = useAuthStore.getState().user?._id || CURRENT_USER_ID;
    const tempId = makeTempId();
    const clientMessageId =
      payload.clientMessageId ||
      `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    const previewText =
      payload.type === 'image'
        ? '[Hình ảnh]'
        : payload.type === 'video'
          ? `[Video] ${payload.fileName || ''}`.trim()
          : payload.type === 'voice' || payload.type === 'audio'
            ? '[Tin nhắn thoại]'
            : payload.type === 'sticker'
              ? payload.stickerLabel
                ? `[Sticker] ${payload.stickerLabel}`
                : '[Sticker]'
              : payload.type === 'location'
                ? `📍 ${payload.locationName || 'Vị trí'}`
                : payload.type === 'file'
                  ? payload.fileName
                    ? `[Tệp] ${payload.fileName}`
                    : '[Tệp đính kèm]'
                  : payload.content;

    const optimisticMsg: Message = {
      id: tempId,
      clientMessageId,
      conversationId: payload.conversationId,
      senderId: myId,
      senderName: 'Bạn',
      type: payload.type === 'audio' ? 'voice' : payload.type,
      content: payload.type === 'text' ? payload.content : previewText,
      createdAt: now,
      status: 'sending',
      imageUrl: payload.imageUrl,
      imageType: payload.imageType,
      imageFileName: payload.imageFileName,
      fileUrl: payload.fileUrl,
      mimeType: payload.mimeType,
      fileName: payload.fileName,
      fileSize:
        payload.fileSize ||
        (payload.fileSizeBytes ? formatFileSize(payload.fileSizeBytes) : undefined),
      fileSizeBytes: payload.fileSizeBytes,
      fileExt:
        payload.fileExt || extractFileExt(payload.fileName, payload.mimeType),
      stickerId: payload.stickerId,
      stickerPackId: payload.stickerPackId,
      stickerUrl: payload.stickerUrl,
      stickerEmoji: payload.stickerEmoji,
      stickerLabel: payload.stickerLabel,
      voiceDurationSec: payload.voiceDurationSec,
      locationName: payload.locationName,
      locationAddress: payload.locationAddress,
      replyTo: payload.replyTo,
    };

    const prevConv = get().conversations.find(
      (c) => c.id === payload.conversationId,
    );

    set((state) => {
      const prevMsgs =
        state.messagesByConversation[payload.conversationId] ?? [];
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [payload.conversationId]: [...prevMsgs, optimisticMsg],
        },
        conversations: state.conversations.map((c) =>
          c.id === payload.conversationId
            ? {
                ...c,
                lastMessageText: previewText,
                lastMessageSender: 'Bạn',
                lastMessageTime: now,
                unreadCount: 0,
              }
            : c,
        ),
      };
    });

    try {
      let data: any;
      if (payload.type === 'image' && payload.imageUrl) {
        const formData = new FormData();
        formData.append('clientMessageId', clientMessageId);
        formData.append('image', {
          uri: payload.imageUrl,
          type: payload.imageType || 'image/jpeg',
          name: payload.imageFileName || `img_${Date.now()}.jpg`,
        } as any);
        const res = await convApi.sendImageMessage(
          payload.conversationId,
          formData,
        );
        data = res.data;
      } else if (
        (payload.type === 'file' ||
          payload.type === 'video' ||
          payload.type === 'audio' ||
          payload.type === 'voice') &&
        payload.fileUrl
      ) {
        const formData = new FormData();
        formData.append('clientMessageId', clientMessageId);
        const kind =
          payload.type === 'video'
            ? 'video'
            : payload.type === 'audio' || payload.type === 'voice'
              ? 'audio'
              : 'file';
        formData.append('kind', kind);
        if (payload.voiceDurationSec !== undefined) {
          formData.append('duration', String(payload.voiceDurationSec));
        }
        formData.append('file', {
          uri: payload.fileUrl,
          type: payload.mimeType || 'application/octet-stream',
          name: payload.fileName || `file_${Date.now()}`,
        } as any);
        const res = await convApi.sendFileMessage(
          payload.conversationId,
          formData,
        );
        data = res.data;
      } else if (payload.type === 'sticker') {
        const res = await convApi.sendStickerMessage(payload.conversationId, {
          stickerId: payload.stickerId,
          packId: payload.stickerPackId,
          emoji: payload.stickerEmoji,
          label: payload.stickerLabel,
          clientMessageId,
        });
        data = res.data;
      } else if (payload.type === 'location') {
        const res = await convApi.sendLocationMessage(payload.conversationId, {
          name: payload.locationName || 'Vị trí đã chia sẻ',
          address: payload.locationAddress || '',
          clientMessageId,
        });
        data = res.data;
      } else {
        const res = await convApi.sendTextMessage(
          payload.conversationId,
          payload.content,
          payload.replyTo?.id,
          clientMessageId,
        );
        data = res.data;
      }

      if (data?.message?._id) {
        const mappedReal = mapBackendMessage(data.message, myId);
        const realId = mappedReal.id;
        set((state) => {
          const list =
            state.messagesByConversation[payload.conversationId] ?? [];
          const alreadyHasReal = list.some((m) => m.id === realId);
          return {
            messagesByConversation: {
              ...state.messagesByConversation,
              [payload.conversationId]: alreadyHasReal
                ? list.filter((m) => m.id !== tempId)
                : list.map((m) =>
                    m.id === tempId
                      ? {
                          ...mappedReal,
                          imageUrl: mappedReal.imageUrl ?? m.imageUrl,
                          fileUrl: mappedReal.fileUrl ?? m.fileUrl,
                          status: 'sent',
                        }
                      : m,
                  ),
            },
          };
        });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi gửi tin nhắn:', err);
      }
      // Đánh dấu thất bại để người dùng thấy rõ và có thể bấm gửi lại
      set((state) => ({
        messagesByConversation: {
          ...state.messagesByConversation,
          [payload.conversationId]: (
            state.messagesByConversation[payload.conversationId] ?? []
          ).map((m) => (m.id === tempId ? { ...m, status: 'failed' } : m)),
        },
        conversations: prevConv
          ? state.conversations.map((c) =>
              c.id === payload.conversationId
                ? {
                    ...c,
                    lastMessageText: prevConv.lastMessageText,
                    lastMessageSender: prevConv.lastMessageSender,
                    lastMessageTime: prevConv.lastMessageTime,
                  }
                : c,
            )
          : state.conversations,
      }));
    }
  },

  retryMessage: async (conversationId, messageId) => {
    const list = get().messagesByConversation[conversationId] ?? [];
    const target = list.find(
      (m) => m.id === messageId && m.status === 'failed',
    );
    if (!target) {
      return;
    }

    // Xóa tin nhắn lỗi cũ trước khi gửi lại
    set((state) => ({
      messagesByConversation: {
        ...state.messagesByConversation,
        [conversationId]: (
          state.messagesByConversation[conversationId] ?? []
        ).filter((m) => m.id !== messageId),
      },
    }));

    await get().sendMessage({
      conversationId,
      clientMessageId: target.clientMessageId,
      type: target.type,
      content: target.content,
      imageUrl: target.imageUrl,
      imageType: target.imageType,
      imageFileName: target.imageFileName,
      fileUrl: target.fileUrl,
      mimeType: target.mimeType,
      fileName: target.fileName,
      fileSize: target.fileSize,
      fileSizeBytes: target.fileSizeBytes,
      fileExt: target.fileExt,
      stickerId: target.stickerId,
      stickerPackId: target.stickerPackId,
      stickerUrl: target.stickerUrl,
      stickerEmoji: target.stickerEmoji,
      stickerLabel: target.stickerLabel,
      locationName: target.locationName,
      locationAddress: target.locationAddress,
      voiceDurationSec: target.voiceDurationSec,
      replyTo: target.replyTo,
    });
  },

  editMessage: async (conversationId, messageId, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const { data } = await convApi.editMessage(conversationId, messageId, trimmed);
    const updatedMsg = data?.message;
    const editedAt = updatedMsg?.editedAt
      ? new Date(updatedMsg.editedAt).getTime()
      : Date.now();
    set((state) => ({
      messagesByConversation: {
        ...state.messagesByConversation,
        [conversationId]: (
          state.messagesByConversation[conversationId] ?? []
        ).map((m) =>
          m.id === messageId
            ? { ...m, content: updatedMsg?.text ?? trimmed, editedAt }
            : m,
        ),
      },
    }));
  },

  recallMessage: async (conversationId, messageId) => {
    await convApi.recallMessage(conversationId, messageId);
    get().handleMessageRecalled(conversationId, messageId);
  },

  toggleMessageReaction: async (conversationId, messageId, emoji) => {
    const myId = useAuthStore.getState().user?._id || CURRENT_USER_ID;
    // Cập nhật lạc quan ở UI
    set((state) => ({
      messagesByConversation: {
        ...state.messagesByConversation,
        [conversationId]: (
          state.messagesByConversation[conversationId] ?? []
        ).map((m) => {
          if (m.id !== messageId) return m;
          const prev = m.reactions ?? [];
          const existing = prev.find((r) => r.emoji === emoji);
          const alreadyReacted = existing?.userIds.includes(myId) ?? false;
          // Mỗi user chỉ có 1 reaction hoặc toggle cùng emoji
          let next: MessageReaction[] = prev
            .map((r) => ({
              ...r,
              userIds: r.userIds.filter((uid) => uid !== myId),
            }))
            .filter((r) => r.userIds.length > 0);
          if (!alreadyReacted) {
            const targetBucket = next.find((r) => r.emoji === emoji);
            if (targetBucket) {
              targetBucket.userIds = [...targetBucket.userIds, myId];
            } else {
              next = [...next, { emoji, userIds: [myId] }];
            }
          }
          return { ...m, reactions: next };
        }),
      },
    }));

    try {
      const { data } = await convApi.toggleMessageReaction(
        conversationId,
        messageId,
        emoji,
      );
      const serverReactions = data?.reactions ?? data?.message?.reactions;
      if (serverReactions) {
        get().handleMessageReaction(conversationId, messageId, serverReactions);
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('Lỗi toggleMessageReaction:', err);
      }
    }
  },

  searchMessages: async (conversationId, query) => {
    const q = query.trim();
    if (!q) return [];
    const { data } = await convApi.searchConversationMessages(conversationId, q);
    const raw = Array.isArray(data?.messages)
      ? data.messages
      : Array.isArray(data)
        ? data
        : [];
    const myId = useAuthStore.getState().user?._id;
    return raw.map((m: any) => mapBackendMessage(m, myId));
  },

  handleTypingEvent: (conversationId, userId, isTyping, displayName) => {
    const myId = useAuthStore.getState().user?._id;
    if (!conversationId || !userId || (myId && String(userId) === String(myId))) {
      return;
    }
    const timerKey = `${conversationId}:${userId}`;
    const existingTimer = typingTimers.get(timerKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingTimers.delete(timerKey);
    }

    set((state) => {
      const current = state.typingByConversation[conversationId] ?? [];
      const filtered = current.filter((u) => u.userId !== userId);
      const next = isTyping
        ? [...filtered, { userId, displayName }]
        : filtered;
      return {
        typingByConversation: {
          ...state.typingByConversation,
          [conversationId]: next,
        },
      };
    });

    if (isTyping) {
      const timeout = setTimeout(() => {
        typingTimers.delete(timerKey);
        set((state) => ({
          typingByConversation: {
            ...state.typingByConversation,
            [conversationId]: (
              state.typingByConversation[conversationId] ?? []
            ).filter((u) => u.userId !== userId),
          },
        }));
      }, 5000);
      typingTimers.set(timerKey, timeout);
    }
  },

  handleMessageSeen: (conversationId, readerId) => {
    const myId = useAuthStore.getState().user?._id;
    if (readerId && myId && String(readerId) === String(myId)) {
      return;
    }
    set((state) => {
      const list = state.messagesByConversation[conversationId];
      if (!list || list.length === 0) return state;
      let changed = false;
      const updated = list.map((m) => {
        const isOwn =
          (myId && m.senderId === String(myId)) ||
          m.senderId === CURRENT_USER_ID;
        if (isOwn && m.status === 'sent') {
          changed = true;
          return { ...m, status: 'seen' as const };
        }
        return m;
      });
      if (!changed) return state;
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: updated,
        },
      };
    });
  },

  handleMessageUpdated: (conversationId, backendMsg) => {
    const msgId = String(backendMsg?._id || backendMsg?.id || '');
    if (!msgId) return;
    const nextText = backendMsg.text ?? backendMsg.content;
    const editedAt = backendMsg.editedAt
      ? new Date(backendMsg.editedAt).getTime()
      : Date.now();
    set((state) => {
      const list = state.messagesByConversation[conversationId];
      if (!list) return state;
      const updatedList = list.map((m) =>
        m.id === msgId
          ? { ...m, content: nextText ?? m.content, editedAt }
          : m,
      );
      const isLast = list[list.length - 1]?.id === msgId;
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: updatedList,
        },
        conversations:
          isLast && nextText
            ? state.conversations.map((c) =>
                c.id === conversationId ? { ...c, lastMessageText: nextText } : c,
              )
            : state.conversations,
      };
    });
  },

  handleMessageRecalled: (conversationId, messageId) => {
    if (!messageId) return;
    set((state) => {
      const list = state.messagesByConversation[conversationId] ?? [];
      const isLast = list[list.length - 1]?.id === messageId;
      const updatedList = list.map((m) =>
        m.id === messageId
          ? {
              ...m,
              type: 'text' as const,
              content: 'Tin nhắn đã được thu hồi',
              isRecalled: true,
              imageUrl: undefined,
              fileUrl: undefined,
              reactions: [],
            }
          : m,
      );
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: updatedList,
        },
        conversations: isLast
          ? state.conversations.map((c) =>
              c.id === conversationId
                ? { ...c, lastMessageText: 'Tin nhắn đã được thu hồi' }
                : c,
            )
          : state.conversations,
      };
    });
  },

  handleMessageReaction: (conversationId, messageId, rawReactions) => {
    if (!messageId) return;
    const normalized = normalizeReactions(rawReactions);
    set((state) => {
      const list = state.messagesByConversation[conversationId];
      if (!list) return state;
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: list.map((m) =>
            m.id === messageId ? { ...m, reactions: normalized } : m,
          ),
        },
      };
    });
  },

  handleIncomingMessage: (conversationId: string, backendMsg: any) => {
    const myId = useAuthStore.getState().user?._id;
    const msg = mapBackendMessage(backendMsg, myId);
    const isFromMe = Boolean(myId && msg.senderId === String(myId));

    set((state) => {
      const list = state.messagesByConversation[conversationId] ?? [];
      if (
        list.some(
          (m) =>
            m.id === msg.id ||
            (msg.clientMessageId &&
              m.clientMessageId === msg.clientMessageId &&
              !m.id.startsWith('temp_')),
        )
      ) {
        return state;
      }

      // Nếu tin nhắn là từ chính mình (server echo qua socket), thay thế tin nhắn tạm (optimistic)
      const tempIndex = list.findIndex(
        (m) =>
          m.id.startsWith('temp_') &&
          ((msg.clientMessageId && m.clientMessageId === msg.clientMessageId) ||
            (m.status === 'sending' &&
              m.senderId === msg.senderId &&
              m.type === msg.type &&
              (m.type === 'image' ||
                m.type === 'file' ||
                m.type === 'video' ||
                m.type === 'voice' ||
                m.content === msg.content))),
      );

      let nextList: Message[];
      if (tempIndex !== -1) {
        nextList = [...list];
        nextList[tempIndex] = { ...msg, status: 'sent' };
      } else {
        nextList = [...list, msg];
      }

      const isCurrentlyViewing = state.activeConversationId === conversationId;
      const shouldIncrementUnread = !isFromMe && !isCurrentlyViewing;

      const convExists = state.conversations.some(
        (c) => c.id === conversationId,
      );
      const updatedConversations = convExists
        ? state.conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  lastMessageText:
                    msg.type === 'image' ? '[Hình ảnh]' : msg.content,
                  lastMessageTime: msg.createdAt,
                  lastMessageSender: msg.senderName,
                  unreadCount: shouldIncrementUnread
                    ? c.unreadCount + 1
                    : c.unreadCount,
                }
              : c,
          )
        : state.conversations;

      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: nextList,
        },
        conversations: updatedConversations,
      };
    });

    if (!get().conversations.some((c) => c.id === conversationId)) {
      get().fetchConversations();
    }

    if (
      !isFromMe &&
      get().activeConversationId === conversationId &&
      useAuthStore.getState().isSessionReady
    ) {
      convApi.markConversationAsRead(conversationId).catch(() => {});
    }
  },

  handlePresenceUpdate: (
    userId: string,
    isOnline: boolean,
    lastSeenAt?: string,
  ) => {
    const lastActiveText = formatLastSeenText(isOnline, lastSeenAt);
    set((state) => ({
      friends: state.friends.map((f) =>
        f.id === userId
          ? {
              ...f,
              isOnline,
              lastActiveText,
            }
          : f,
      ),
      conversations: state.conversations.map((c) => {
        if (c.members.some((m) => m.id === userId)) {
          return {
            ...c,
            isOnline,
            lastActiveText,
            members: c.members.map((m) =>
              m.id === userId ? { ...m, isOnline, lastActiveText } : m,
            ),
          };
        }
        return c;
      }),
    }));
  },

  acceptFriendRequest: async (requestId: string) => {
    await friendApi.acceptFriendRequest(requestId);
    set((state) => ({
      friendRequests: state.friendRequests.filter((r) => r.id !== requestId),
    }));
    await get().fetchFriends();
    await get().fetchConversations();
  },

  declineFriendRequest: async (requestId: string) => {
    await friendApi.declineFriendRequest(requestId);
    set((state) => ({
      friendRequests: state.friendRequests.filter((r) => r.id !== requestId),
    }));
  },

  cancelFriendRequest: async (requestId: string) => {
    const target = get().sentFriendRequests.find((r) => r.id === requestId);
    await friendApi.cancelFriendRequest(requestId);
    set((state) => ({
      sentFriendRequests: state.sentFriendRequests.filter(
        (r) => r.id !== requestId,
      ),
      sentFriendPhones: target
        ? state.sentFriendPhones.filter((uid) => uid !== target.userId)
        : state.sentFriendPhones,
    }));
  },

  sendFriendRequestByPhone: async (userIdOrUsername: string) => {
    await get().sendFriendRequestById(userIdOrUsername);
  },

  sendFriendRequestById: async (userId: string) => {
    const { data } = await friendApi.sendFriendRequest(userId);
    if (data?.status === 'friend') {
      set((state) => ({
        friendSuggestions: state.friendSuggestions.filter((u) => u.id !== userId),
      }));
      await get().fetchFriends();
      await get().fetchFriendRequests();
    } else {
      set((state) => ({
        sentFriendPhones: state.sentFriendPhones.includes(userId)
          ? state.sentFriendPhones
          : [...state.sentFriendPhones, userId],
      }));
      get().fetchSentFriendRequests();
    }
    return data;
  },

  removeFriend: async (friendshipId: string) => {
    await friendApi.removeFriend(friendshipId);
    set((state) => ({
      friends: state.friends.filter(
        (f) => f.friendshipId !== friendshipId && f.id !== friendshipId,
      ),
    }));
  },

  toggleLikePost: (postId) =>
    set((state) => ({
      timelinePosts: state.timelinePosts.map((p) =>
        p.id === postId
          ? {
              ...p,
              isLiked: !p.isLiked,
              likes: p.isLiked ? p.likes - 1 : p.likes + 1,
            }
          : p,
      ),
    })),

  addTimelinePost: (content, authorName) =>
    set((state) => ({
      timelinePosts: [
        {
          id: `p_${Date.now()}`,
          authorId: useAuthStore.getState().user?._id || CURRENT_USER_ID,
          authorName,
          createdAt: Date.now(),
          content,
          likes: 0,
          isLiked: false,
          commentsCount: 0,
        },
        ...state.timelinePosts,
      ],
    })),

  reset: () => {
    cancelPendingChatCache();
    for (const timer of typingTimers.values()) {
      clearTimeout(timer);
    }
    typingTimers.clear();
    set({
      conversations: [],
      messagesByConversation: {},
      friends: [],
      friendRequests: [],
      sentFriendRequests: [],
      friendSuggestions: [],
      timelinePosts: createInitialTimelinePosts(),
      sentFriendPhones: [],
      activeConversationId: null,
      hydratedUserId: null,
      syncStatus: 'idle',
      lastSyncedAt: null,
      loadingConversations: false,
      loadingFriends: false,
      loadingSuggestions: false,
      loadingMessages: {},
      loadingMoreMessages: {},
      hasMoreMessages: {},
      nextCursorByConversation: {},
      typingByConversation: {},
    });
  },
}));

// Tự động lưu dữ liệu chat vào MMKV (debounced) mỗi khi dữ liệu thay đổi
useChatStore.subscribe((state, prevState) => {
  if (!state.hydratedUserId || state.hydratedUserId !== prevState.hydratedUserId) {
    return;
  }

  const changed =
    state.conversations !== prevState.conversations ||
    state.messagesByConversation !== prevState.messagesByConversation ||
    state.friends !== prevState.friends ||
    state.friendRequests !== prevState.friendRequests ||
    state.hasMoreMessages !== prevState.hasMoreMessages ||
    state.nextCursorByConversation !== prevState.nextCursorByConversation;

  if (!changed) {
    return;
  }

  schedulePersistChatCache(state.hydratedUserId, {
    conversations: state.conversations,
    messagesByConversation: state.messagesByConversation,
    friends: state.friends,
    friendRequests: state.friendRequests,
    hasMoreMessages: state.hasMoreMessages,
    nextCursorByConversation: state.nextCursorByConversation,
  });
});
